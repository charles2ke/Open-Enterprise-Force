import type { CrmRecord, RecordData } from '@titoforce/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db, SqlParam } from '../src/db/database.ts';
import { PostingService } from '../src/modules/posting.ts';
import type { Principal } from '../src/platform/principal.ts';
import { buildServices, type Services } from '../src/services.ts';
import { isoDate } from '../src/util.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

let s: Services;
let admin: Principal;
let benjamin: Principal;
let mateo: Principal;
let accounts: Record<string, string | null>;
let account: CrmRecord;

beforeAll(async () => {
  s = await createTestServices();
  [admin, benjamin, mateo] = await Promise.all(['admin', 'benjamin', 'mateo'].map((k) => principal(s, k)));
  accounts = { ...(await s.posting.status(admin)).accounts };
  account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
});
afterAll(() => s?.close());

const today = () => isoDate(new Date());

async function find(object: string, field: string, value: string): Promise<CrmRecord[]> {
  return (await s.records.query(admin, object, { filters: { match: 'all', rules: [{ field, op: 'eq', value }] }, pageSize: 100 })).records;
}

/** What automatic entries posted for a document, in total and per account. */
async function ledger(id: string): Promise<{ entries: CrmRecord[]; net: Record<string, number> }> {
  const rows = await s.db.all<{ record_id: string }>("SELECT record_id FROM posting_records WHERE source_id = ? AND kind = 'gl'", [id]);
  const entries: CrmRecord[] = [];
  const net: Record<string, number> = {};
  for (const row of rows) {
    const entry = await s.records.get(admin, 'journal_entry', row.record_id);
    expect(entry.fields).toMatchObject({ status: 'Posted', difference: 0 });
    entries.push(entry);
    for (const l of await find('journal_line', 'journal_entry', entry.id)) {
      const key = Object.keys(accounts).find((k) => accounts[k] === l.fields.gl_account) ?? String(l.fields.gl_account);
      net[key] = Math.round(((net[key] ?? 0) + Number(l.fields.debit ?? 0) - Number(l.fields.credit ?? 0)) * 100) / 100;
      if (!net[key]) delete net[key];
    }
  }
  return { entries, net };
}

async function reconciles(): Promise<void> {
  const rows = (await s.records.query(admin, 'gl_account', { pageSize: 200 })).records;
  const sum = (f: string) => rows.reduce((n, r) => n + Number(r.fields[f] ?? 0), 0);
  expect(sum('total_debits')).toBeCloseTo(sum('total_credits'), 2);
  for (const item of (await s.records.query(admin, 'inventory_item', { pageSize: 200 })).records) {
    const moves = await find('stock_movement', 'inventory_item', item.id);
    expect(moves.reduce((n, m) => n + Number(m.fields.quantity_change), 0), item.name).toBe(Number(item.fields.on_hand ?? 0));
  }
  expect((await s.posting.status(admin)).pending).toBe(0);
}

async function enableEuro(): Promise<void> {
  if (!s.currency.settings().active.includes('EUR')) await s.currency.configure({ add: [{ currency: 'EUR', rate: 1 }] });
}

async function forgetSettlementRate(paymentId: string): Promise<void> {
  const row = await s.db.get<{ state: unknown }>("SELECT state FROM posting_documents WHERE record_id = ? AND kind = 'gl'", [paymentId]);
  const state = (typeof row?.state === 'string' ? JSON.parse(row.state) : row?.state) as Record<string, unknown> | undefined;
  if (!state) throw new Error(`Missing posting state for ${paymentId}`);
  delete state.settlementRate;
  await s.db.run("UPDATE posting_documents SET state = ? WHERE record_id = ? AND kind = 'gl'", [JSON.stringify(state), paymentId]);
}

async function invoice(fields: RecordData, amount: number): Promise<CrmRecord> {
  const inv = await s.records.create(benjamin, 'invoice', { account: account.id, status: 'Draft', invoice_date: '2025-03-01', ...fields });
  await s.records.create(benjamin, 'invoice_line', { name: 'Work', invoice: inv.id, quantity: 1, unit_price: amount });
  return inv;
}

describe('general ledger posting', () => {
  it('starts with the demo documents already covered', async () => {
    expect(await s.posting.status(admin)).toMatchObject({ enabled: true, pending: 0, failed: [] });
    expect(await s.db.get('SELECT record_id FROM posting_records')).toBeUndefined();
  });

  it('holds the posting settings lock through posting and configuration transactions on PostgreSQL', async () => {
    if (s.db.dialect !== 'postgres') return;
    const inv = await invoice({ name: 'INV-POSTING-LOCK' }, 10);
    const drain = vi.spyOn(s.posting, 'drain').mockResolvedValue();
    try {
      await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    } finally {
      drain.mockRestore();
    }
    for (const action of [() => s.posting.drain(), () => s.posting.configure(admin, { enabled: true })]) {
      let entered!: () => void;
      let release!: () => void;
      const inside = new Promise<void>((resolve) => { entered = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const original = s.db.transaction.bind(s.db);
      let first = true;
      s.db.transaction = async <T>(fn: (tx: Db) => Promise<T>, opts?: { snapshot?: boolean }) => {
        if (!first) return original(fn, opts);
        first = false;
        return original((tx) => fn(new Proxy(tx, {
          get(target, prop, receiver) {
            if (prop !== 'get') return Reflect.get(target, prop, receiver);
            return async (sql: string, params?: SqlParam[]) => {
              const result = await target.get(sql, params);
              if (sql === 'SELECT value FROM settings WHERE key = ?' && params?.[0] === 'gl_posting') {
                entered();
                await gate;
              }
              return result;
            };
          },
        })), opts);
      };
      const running = action();
      try {
        await inside;
        const lock = await s.db.get<{ acquired: boolean }>(
          "SELECT pg_try_advisory_xact_lock(hashtextextended(current_schema() || ':' || ?, 0)) AS acquired", ['posting-settings'],
        );
        expect(lock?.acquired).toBe(false);
      } finally {
        release();
        try {
          await running;
        } finally {
          s.db.transaction = original;
        }
      }
    }
  });

  it('takes the inventory-item lock before recomputing stock movement roll-ups on PostgreSQL', async () => {
    if (s.db.dialect !== 'postgres') return;
    const item = (await s.records.query(admin, 'inventory_item', { pageSize: 1 })).records[0]!;
    const before = Number(item.fields.on_hand ?? 0);
    let entered!: () => void;
    let release!: () => void;
    const acquired = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const held = s.db.transaction(async (tx) => {
      await tx.get('SELECT id FROM records WHERE id = ? FOR UPDATE', [item.id]);
      entered();
      await gate;
    });
    await acquired;

    let movement: Promise<CrmRecord> | undefined;
    try {
      movement = s.records.create(admin, 'stock_movement', {
        name: 'Stock roll-up lock check',
        inventory_item: item.id,
        type: 'Receipt',
        quantity: 3,
        movement_date: today(),
      }, { silent: true });
      await vi.waitFor(async () => {
        const waiting = await s.db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'SELECT id FROM records WHERE id = $1 FOR UPDATE%'",
        );
        expect(Number(waiting?.c)).toBeGreaterThan(0);
      });
    } finally {
      release();
      await held;
      if (movement) await movement;
    }

    expect(Number((await s.records.getRaw(item.id))!.fields.on_hand)).toBe(before + 3);
  });

  it('posts an invoice when it is issued, corrects it when it changes and reverses it when void', async () => {
    const inv = await invoice({ name: 'INV-P1', tax_rate: 8.25 }, 100);
    expect((await ledger(inv.id)).entries).toEqual([]);

    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    let posted = await ledger(inv.id);
    expect(posted.net).toEqual({ receivable: 108.25, sales_tax: -8.25, revenue: -100 });
    expect(posted.entries.map((e) => [e.name, e.fields.entry_date, e.fields.invoice])).toEqual([['INV-P1', '2025-03-01', inv.id]]);

    // Unrelated edits and repeated runs post nothing.
    await s.records.update(benjamin, 'invoice', inv.id, { payment_terms: 'Net 60' });
    await s.db.run("INSERT INTO posting_queue (record_id, object_api_name, token, created_at) VALUES (?, 'invoice', 'again', ?)", [inv.id, new Date().toISOString()]);
    await Promise.all([s.posting.drain(), s.posting.drain(), s.posting.drain()]);
    expect((await ledger(inv.id)).entries).toHaveLength(1);

    await s.records.create(benjamin, 'invoice_line', { name: 'More', invoice: inv.id, quantity: 2, unit_price: 25 });
    posted = await ledger(inv.id);
    expect(posted.entries).toHaveLength(3);
    expect(posted.net).toEqual({ receivable: 162.38, sales_tax: -12.38, revenue: -150 });

    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Void' });
    posted = await ledger(inv.id);
    expect(posted.entries).toHaveLength(4);
    expect(posted.net).toEqual({});
    expect(posted.entries.some((e) => e.name === 'INV-P1 #2 (reversal)' && e.fields.entry_date === today())).toBe(true);
    await reconciles();
  });

  it('posts bills and payments and reverses them when deleted', async () => {
    const vendor = (await s.records.query(admin, 'vendor', { pageSize: 1 })).records[0]!;
    const bill = await s.records.create(benjamin, 'vendor_bill', { name: 'BILL-P1', vendor: vendor.id, status: 'Approved', bill_date: '2025-03-02', amount: 500 });
    expect((await ledger(bill.id)).net).toEqual({ expense: 500, payable: -500 });
    const payment = await s.records.create(benjamin, 'payment', { name: 'PAY-P1', direction: 'Outgoing', vendor_bill: bill.id, amount: 200, payment_date: '2025-03-03' });
    expect((await ledger(payment.id)).net).toEqual({ payable: 200, cash: -200 });
    await s.records.update(benjamin, 'payment', payment.id, { amount: 250 });
    expect((await ledger(payment.id)).net).toEqual({ payable: 250, cash: -250 });

    await s.records.delete(admin, 'payment', payment.id);
    await s.records.delete(admin, 'vendor_bill', bill.id);
    expect((await ledger(payment.id)).net).toEqual({});
    expect((await ledger(bill.id)).net).toEqual({});
    await reconciles();
  });

  it('settles the accounts booked on invoices and bills, including after their postings change', async () => {
    const receivable = await s.records.create(admin, 'gl_account', { account_number: '1199', account_name: 'Other receivables', account_type: 'Asset', active: true });
    const payable = await s.records.create(admin, 'gl_account', { account_number: '2099', account_name: 'Other payables', account_type: 'Liability', active: true });
    const vendor = (await s.records.query(admin, 'vendor', { pageSize: 1 })).records[0]!;
    const inv = await invoice({ name: 'INV-BOOKED-ACCOUNT' }, 100);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    const bill = await s.records.create(benjamin, 'vendor_bill', { name: 'BILL-BOOKED-ACCOUNT', vendor: vendor.id, status: 'Approved', bill_date: '2025-03-02', amount: 100 });
    try {
      await s.posting.configure(admin, { enabled: true, accounts: { receivable: receivable.id, payable: payable.id } });
      const incoming = await s.records.create(benjamin, 'payment', { name: 'PAY-BOOKED-AR', direction: 'Incoming', invoice: inv.id, amount: 40, payment_date: '2025-03-03' }, { silent: true });
      const outgoing = await s.records.create(benjamin, 'payment', { name: 'PAY-BOOKED-AP', direction: 'Outgoing', vendor_bill: bill.id, amount: 40, payment_date: '2025-03-03' }, { silent: true });
      await s.posting.drain();
      expect((await ledger(inv.id)).net.receivable).toBe(100);
      expect((await ledger(bill.id)).net.payable).toBe(-100);
      expect((await ledger(incoming.id)).net).toEqual({ cash: 40, receivable: -40 });
      expect((await ledger(outgoing.id)).net).toEqual({ cash: -40, payable: 40 });

      const [invoiceLine] = await find('invoice_line', 'invoice', inv.id);
      await s.records.update(benjamin, 'invoice_line', invoiceLine!.id, { unit_price: 120 });
      await s.records.update(benjamin, 'vendor_bill', bill.id, { amount: 120 });
      expect((await ledger(incoming.id)).net).toEqual({ cash: 40, [receivable.id]: -40 });
      expect((await ledger(outgoing.id)).net).toEqual({ cash: -40, [payable.id]: 40 });
    } finally {
      await s.posting.configure(admin, { enabled: true, accounts: { receivable: accounts.receivable, payable: accounts.payable } });
    }
  });

  it('retains the cancellation date when posting is disabled', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2031-01-30T12:00:00Z'));
      const inv = await invoice({ name: 'INV-DISABLED-DELETE', status: 'Sent' }, 10);
      await s.posting.configure(admin, { enabled: false });
      vi.setSystemTime(new Date('2031-01-31T12:00:00Z'));
      await s.records.delete(admin, 'invoice', inv.id);
      vi.setSystemTime(new Date('2031-02-01T12:00:00Z'));
      await s.posting.configure(admin, { enabled: true });
      expect((await ledger(inv.id)).entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe('2031-01-31');
      await reconciles();
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the latest cancellation after a document is reissued before draining', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2031-01-30T12:00:00Z'));
      const inv = await invoice({ name: 'INV-REISSUED-VOID', status: 'Sent' }, 10);
      const drain = vi.spyOn(s.posting, 'drain').mockResolvedValue();
      try {
        vi.setSystemTime(new Date('2031-01-31T12:00:00Z'));
        await s.records.update(benjamin, 'invoice', inv.id, { status: 'Void' });
        vi.setSystemTime(new Date('2031-02-01T12:00:00Z'));
        await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
        vi.setSystemTime(new Date('2031-02-02T12:00:00Z'));
        await s.records.update(benjamin, 'invoice', inv.id, { status: 'Void' });
      } finally {
        drain.mockRestore();
      }
      vi.setSystemTime(new Date('2031-02-03T12:00:00Z'));
      await s.posting.retry(admin);
      expect((await ledger(inv.id)).entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe('2031-02-02');
      await reconciles();
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses a product's revenue account", async () => {
    const own = await s.records.create(admin, 'gl_account', { account_number: '4900', account_name: 'Special', account_type: 'Revenue', active: true });
    const product = await s.records.create(admin, 'product', { name: 'Special thing', list_price: 10, active: true, revenue_account: own.id });
    const inv = await invoice({ name: 'INV-P2' }, 40);
    await s.records.create(benjamin, 'invoice_line', { name: 'Special', invoice: inv.id, product: product.id, quantity: 1, unit_price: 10 });
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    expect((await ledger(inv.id)).net).toEqual({ receivable: 50, revenue: -40, [own.id]: -10 });
  });

  it('uses the default revenue account unless the standard product field names a GL account', async () => {
    const own = await s.records.create(admin, 'gl_account', { account_number: '4901', account_name: 'Ignored', account_type: 'Revenue', active: true });
    const product = await s.records.create(admin, 'product', { name: 'Custom account thing', list_price: 10, active: true, revenue_account: own.id });
    const post = async (name: string) => {
      const inv = await invoice({ name }, 40);
      await s.records.create(benjamin, 'invoice_line', { name: 'Special', invoice: inv.id, product: product.id, quantity: 1, unit_price: 10 });
      await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
      return (await ledger(inv.id)).net;
    };

    const field = s.metadata.field.bind(s.metadata);
    const spy = vi.spyOn(s.metadata, 'field').mockImplementation((object, name) => {
      const def = field(object, name);
      return def && object === 'product' && name === 'revenue_account' ? { ...def, isCustom: true } : def;
    });
    try {
      expect(await post('INV-CUSTOM-REVENUE')).toEqual({ receivable: 50, revenue: -50 });
    } finally {
      spy.mockRestore();
    }

    // A value that is not a GL account, as stored data may hold.
    const row = await s.db.get<{ data: unknown }>('SELECT data FROM records WHERE id = ?', [product.id]);
    const data = (typeof row!.data === 'string' ? JSON.parse(row!.data) : row!.data) as RecordData;
    await s.db.run('UPDATE records SET data = ? WHERE id = ?', [JSON.stringify({ ...data, revenue_account: account.id }), product.id]);
    expect(await post('INV-INVALID-REVENUE')).toEqual({ receivable: 50, revenue: -50 });
  });

  it('keeps automatic entries in step with their document', async () => {
    const inv = await invoice({ name: 'INV-P3', status: 'Sent' }, 10);
    const [entry] = (await ledger(inv.id)).entries;
    await expect(s.records.update(admin, 'journal_entry', entry!.id, { status: 'Void' })).rejects.toMatchObject({ status: 400 });
    await expect(s.records.delete(admin, 'journal_entry', entry!.id)).rejects.toMatchObject({ status: 400 });
    await s.records.update(admin, 'journal_entry', entry!.id, { memo: 'Checked' });
  });

  it('rolls back a failed posting, reports it and posts it on retry', async () => {
    const inv = await invoice({ name: 'INV-P4' }, 75);
    const spy = vi.spyOn(PostingService.prototype as unknown as { mark(): Promise<void> }, 'mark').mockRejectedValue(new Error('Disk full'));
    const before = (await s.records.query(admin, 'journal_entry', {})).total;
    try {
      await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    } finally {
      spy.mockRestore();
    }
    expect((await s.records.query(admin, 'journal_entry', {})).total).toBe(before);
    expect(await s.posting.status(benjamin)).toMatchObject({ pending: 1, canConfigure: false, failed: [{ recordId: inv.id, name: 'INV-P4', error: 'Disk full' }] });
    await expect(s.posting.retry(benjamin)).rejects.toMatchObject({ status: 403 });
    await s.posting.retry(admin);
    expect((await ledger(inv.id)).net).toEqual({ receivable: 75, revenue: -75 });
    await reconciles();
  });

  it('only reports failures for readable documents, including shared records', async () => {
    const own = await invoice({ name: 'INV-FAIL-OWN' }, 10);
    const other = await s.records.create(admin, 'invoice', { name: 'INV-FAIL-SHARED', account: account.id, status: 'Draft', invoice_date: '2025-03-01' });
    const restricted: Principal = {
      ...benjamin,
      permissions: {
        ...benjamin.permissions!,
        objects: { ...benjamin.permissions!.objects, invoice: { read: 'own', create: false, edit: 'none', delete: 'none' } },
      },
    };
    const noInvoices: Principal = {
      ...restricted,
      permissions: { ...restricted.permissions!, objects: { ...restricted.permissions!.objects, invoice: { read: 'none', create: false, edit: 'none', delete: 'none' } } },
    };
    const missingIds = Array.from({ length: 51 }, (_, i) => `posting-missing-${i}`);
    let ruleId: string | undefined;
    try {
      for (const id of missingIds) {
        await s.db.run("INSERT INTO posting_queue (record_id, object_api_name, token, created_at, error) VALUES (?, 'invoice', ?, '2000-01-01', 'Deleted secret')", [id, id]);
      }
      for (const doc of [own, other]) {
        await s.db.run("INSERT INTO posting_queue (record_id, object_api_name, token, created_at, error) VALUES (?, 'invoice', ?, '2001-01-01', ?)", [
          doc.id, doc.id, `Failure for ${doc.name}`,
        ]);
      }
      expect((await s.posting.status(noInvoices)).failed).toEqual([]);
      expect((await s.posting.status(restricted)).failed).toEqual([{ recordId: own.id, object: 'invoice', name: own.name, error: 'Failure for INV-FAIL-OWN' }]);
      const adminFailures = (await s.posting.status(admin)).failed;
      expect(adminFailures).toHaveLength(50);
      expect(adminFailures).toContainEqual({ recordId: missingIds[0], object: 'invoice', name: missingIds[0], error: 'Deleted secret' });
      expect(adminFailures.map((f) => f.recordId)).not.toContain(own.id);

      const rule = await s.sharing.create({
        object: 'invoice', name: 'Share failed invoice', description: '', type: 'criteria', ownerRoles: [],
        criteria: { match: 'all', rules: [{ field: 'name', op: 'eq', value: other.name }] },
        shareWith: [restricted.roleId!], access: 'read', active: true,
      });
      ruleId = rule.id;
      expect((await s.posting.status(restricted)).failed.map((f) => f.recordId)).toEqual(expect.arrayContaining([own.id, other.id]));
      expect((await s.posting.status(noInvoices)).failed).toEqual([]);
    } finally {
      if (ruleId) await s.sharing.delete(ruleId);
      for (const id of [...missingIds, own.id, other.id]) await s.db.run('DELETE FROM posting_queue WHERE record_id = ?', [id]);
    }
  });

  it('reports failed reversals of deleted documents only with read-all access to their object', async () => {
    const inv = await invoice({ name: 'INV-DELETED-FAIL', status: 'Sent' }, 10);
    const own: Principal = {
      ...benjamin,
      permissions: {
        ...benjamin.permissions!,
        objects: { ...benjamin.permissions!.objects, invoice: { read: 'own', create: false, edit: 'none', delete: 'none' } },
      },
    };
    const shared: Principal = { ...own, userId: mateo.userId, roleId: mateo.roleId };
    const readAll: Principal = {
      ...own,
      permissions: { ...own.permissions!, objects: { ...own.permissions!.objects, invoice: { read: 'all', create: false, edit: 'none', delete: 'none' } } },
    };
    const noInvoices: Principal = {
      ...own,
      permissions: {
        ...own.permissions!,
        objects: {
          ...own.permissions!.objects,
          invoice: { read: 'none', create: false, edit: 'none', delete: 'none' },
          vendor_bill: { read: 'all', create: false, edit: 'none', delete: 'none' },
        },
      },
    };
    const rule = await s.sharing.create({
      object: 'invoice', name: 'Share deleted failure', description: '', type: 'criteria', ownerRoles: [],
      criteria: { match: 'all', rules: [{ field: 'name', op: 'eq', value: inv.name }] },
      shareWith: [shared.roleId!], access: 'read', active: true,
    });
    try {
      await s.db.run("INSERT INTO posting_queue (record_id, object_api_name, token, created_at, error) VALUES (?, 'invoice', ?, '2001-01-01', 'Before deletion')", [inv.id, inv.id]);
      expect((await s.posting.status(own)).failed.map((f) => f.recordId)).toContain(inv.id);
      expect((await s.posting.status(shared)).failed.map((f) => f.recordId)).toContain(inv.id);
      const spy = vi.spyOn(PostingService.prototype as unknown as { mark(): Promise<void> }, 'mark').mockRejectedValue(new Error('Reversal failed'));
      try {
        await s.records.delete(admin, 'invoice', inv.id);
      } finally {
        spy.mockRestore();
      }
      const failure = { recordId: inv.id, object: 'invoice', name: inv.id, error: 'Reversal failed' };
      expect(await s.posting.status(readAll)).toMatchObject({ pending: 1, failed: [failure] });
      expect((await s.posting.status(admin)).failed).toEqual([failure]);
      for (const principal of [own, shared, noInvoices]) expect((await s.posting.status(principal)).failed).toEqual([]);
      await s.posting.retry(admin);
      expect((await ledger(inv.id)).net).toEqual({});
      await reconciles();
    } finally {
      await s.sharing.delete(rule.id);
      await s.db.run('DELETE FROM posting_queue WHERE record_id = ?', [inv.id]);
    }
  });

  it('posts what was left in the queue when the server stopped', async () => {
    const drain = vi.spyOn(PostingService.prototype, 'drain').mockResolvedValue();
    const inv = await invoice({ name: 'INV-P5', status: 'Sent' }, 20);
    drain.mockRestore();
    expect((await ledger(inv.id)).entries).toEqual([]);
    const restarted = await buildServices(s.config, s.db);
    await restarted.posting.start();
    await restarted.posting.stop();
    expect((await ledger(inv.id)).net).toEqual({ receivable: 20, revenue: -20 });
  });

  it('leaves documents issued while it was off out, unless asked to include them', async () => {
    await s.posting.configure(admin, { enabled: false });
    const skipped = await invoice({ name: 'INV-P6', status: 'Sent' }, 30);
    await s.posting.configure(admin, { enabled: true });
    await s.records.update(benjamin, 'invoice', skipped.id, { tax_rate: 10 });
    expect((await ledger(skipped.id)).entries).toEqual([]);
    // Once it is a draft again there is nothing to double: the next time it is issued it is posted.
    await s.records.update(benjamin, 'invoice', skipped.id, { status: 'Draft' });
    await s.records.update(benjamin, 'invoice', skipped.id, { status: 'Sent' });
    expect((await ledger(skipped.id)).net).toEqual({ receivable: 33, revenue: -30, sales_tax: -3 });
    await expect(s.posting.configure(benjamin, { enabled: false })).rejects.toMatchObject({ status: 403 });
    await expect(s.posting.status(await principal(s, 'liam'))).rejects.toMatchObject({ status: 403 });
  });
});

describe('shipments', () => {
  async function stocked(onHand: number, reorder?: number) {
    const product = await s.records.create(admin, 'product', { name: `Widget ${Math.random()}`, list_price: 20, active: true });
    const warehouse = (await find('warehouse', 'name', 'Austin Service Depot'))[0]!;
    const item = await s.records.create(admin, 'inventory_item', { name: `${product.name} · AUS`, product: product.id, warehouse: warehouse.id, unit_cost: 7.5, reorder_point: reorder ?? null, owner_id: (await demoUser(s, 'mateo')).id });
    await s.records.create(admin, 'stock_movement', { name: 'Opening', inventory_item: item.id, type: 'Receipt', quantity: onHand, movement_date: today() });
    const order = await s.records.create(admin, 'sales_order', { name: `SO-${product.name}`, account: account.id, status: 'Confirmed', warehouse: warehouse.id, order_date: today() });
    await s.records.create(admin, 'sales_order_line', { name: 'Widgets', sales_order: order.id, product: product.id, quantity: 6, unit_price: 20 });
    const hand = async () => Number((await s.records.get(admin, 'inventory_item', item.id)).fields.on_hand ?? 0);
    return { product, item, order, hand };
  }

  it('uses the cancellation date for delayed ledger and stock reversals', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2031-01-30T12:00:00Z'));
      const { item, order, hand } = await stocked(10);
      const shipment = await s.records.create(mateo, 'shipment', {
        name: 'SHP-DELAYED-RETURN', sales_order: order.id, status: 'Shipped', ship_date: '2031-01-30',
      });
      const inv = await invoice({ name: 'INV-DELAYED-VOID', status: 'Sent' }, 10);
      const drain = vi.spyOn(s.posting, 'drain').mockResolvedValue();
      try {
        vi.setSystemTime(new Date('2031-01-31T12:00:00Z'));
        await s.records.update(benjamin, 'invoice', inv.id, { status: 'Void' });
        await s.records.delete(admin, 'shipment', shipment.id);
        vi.setSystemTime(new Date('2031-02-01T12:00:00Z'));
        await s.records.update(benjamin, 'invoice', inv.id, { payment_terms: 'Net 60' });
      } finally {
        drain.mockRestore();
      }
      vi.setSystemTime(new Date('2031-02-01T12:00:00Z'));
      await s.posting.retry(admin);

      expect((await ledger(inv.id)).entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe('2031-01-31');
      expect((await ledger(shipment.id)).entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe('2031-01-31');
      const movements = await find('stock_movement', 'inventory_item', item.id);
      expect(movements.find((m) => m.name === 'Return SHP-DELAYED-RETURN')?.fields.movement_date).toBe('2031-01-31');
      expect(await hand()).toBe(10);
      await reconciles();
    } finally {
      vi.useRealTimers();
    }
  });

  it('deduct stock once, post its cost and warn about low stock', async () => {
    const { item, order, hand } = await stocked(10, 5);
    const shp = await s.records.create(mateo, 'shipment', { name: 'SHP-P1', sales_order: order.id, status: 'Packed' });
    expect(await hand()).toBe(10);
    await s.records.update(mateo, 'shipment', shp.id, { status: 'Shipped' });
    expect(await hand()).toBe(4);
    await s.records.update(mateo, 'shipment', shp.id, { status: 'Delivered' });
    await s.posting.drain();
    expect(await hand()).toBe(4);
    expect((await ledger(shp.id)).net).toEqual({ cogs: 45, inventory: -45 });
    expect((await s.notifications.list((await demoUser(s, 'mateo')).id, 100)).items.map((n) => n.title)).toContain(`📦 Low stock: ${item.name}`);

    // A second shipment of the same order has nothing left to ship.
    await s.records.create(mateo, 'shipment', { name: 'SHP-P2', sales_order: order.id, status: 'Shipped' });
    expect(await hand()).toBe(4);

    await s.records.update(mateo, 'shipment', shp.id, { status: 'Packed' });
    expect(await hand()).toBe(10);
    expect((await ledger(shp.id)).net).toEqual({});
    await s.records.update(mateo, 'shipment', shp.id, { status: 'Shipped' });
    expect(await hand()).toBe(4);
    await s.records.delete(admin, 'shipment', shp.id);
    expect(await hand()).toBe(10);
    expect((await ledger(shp.id)).net).toEqual({});
    await reconciles();
  });

  it('keep movements entered by hand, e.g. for a partial shipment', async () => {
    const { item, order, hand } = await stocked(10);
    const shp = await s.records.create(mateo, 'shipment', { name: 'SHP-P3', sales_order: order.id, status: 'Packed' });
    await s.records.create(mateo, 'stock_movement', { name: 'Two now', inventory_item: item.id, type: 'Shipment', quantity: 2, movement_date: today(), shipment: shp.id });
    await s.records.update(mateo, 'shipment', shp.id, { status: 'Shipped' });
    expect(await hand()).toBe(8);
    expect((await ledger(shp.id)).net).toEqual({ cogs: 15, inventory: -15 });
    await s.records.create(mateo, 'shipment', { name: 'SHP-P4', sales_order: order.id, status: 'Shipped' });
    expect(await hand()).toBe(4);
    await reconciles();
  });

  it('rejects manual movements added or moved onto an automatically posted shipment', async () => {
    const { item, order, hand } = await stocked(10);
    const shipment = await s.records.create(mateo, 'shipment', { name: 'SHP-AUTO-GUARD', sales_order: order.id, status: 'Shipped' });
    const fields = { inventory_item: item.id, type: 'Shipment', quantity: 2, movement_date: today() };
    await expect(s.records.create(mateo, 'stock_movement', { name: 'Too late', ...fields, shipment: shipment.id }))
      .rejects.toThrow('Stock movements cannot be added to an automatically posted shipment');
    const other = await s.records.create(mateo, 'stock_movement', { name: 'Separate receipt', inventory_item: item.id, type: 'Receipt', quantity: 2, movement_date: today() });
    await expect(s.records.update(mateo, 'stock_movement', other.id, { shipment: shipment.id }))
      .rejects.toThrow('Stock movements cannot be added to an automatically posted shipment');
    expect(await hand()).toBe(6);
    expect((await find('stock_movement', 'shipment', shipment.id))).toHaveLength(1);
    expect((await ledger(shipment.id)).net).toEqual({ cogs: 45, inventory: -45 });
    await reconciles();
  });

  it('serializes manual movement creation with automatic shipment posting', async () => {
    const { item, order, hand } = await stocked(10);
    const shipment = await s.records.create(mateo, 'shipment', { name: 'SHP-AUTO-RACE', sales_order: order.id, status: 'Packed' });
    const [shipped, manual] = await Promise.allSettled([
      s.records.update(mateo, 'shipment', shipment.id, { status: 'Shipped' }),
      s.records.create(mateo, 'stock_movement', {
        name: 'Concurrent manual movement', inventory_item: item.id, type: 'Shipment', quantity: 2, movement_date: today(), shipment: shipment.id,
      }),
    ]);
    expect(shipped.status).toBe('fulfilled');
    if (manual.status === 'rejected') expect(manual.reason.message).toContain('Stock movements cannot be added to an automatically posted shipment');
    await s.posting.drain();
    expect(await hand()).toBe(manual.status === 'fulfilled' ? 8 : 4);
    expect((await ledger(shipment.id)).net).toEqual(manual.status === 'fulfilled'
      ? { cogs: 15, inventory: -15 }
      : { cogs: 45, inventory: -45 });
    await reconciles();
  });

  it('updates shipment posting dates without rewriting posted or manual stock movements', async () => {
    const originalDate = '2024-01-10';
    const historicDate = '2024-01-15';
    const automatic = await stocked(10);
    const automaticShipment = await s.records.create(mateo, 'shipment', {
      name: 'SHP-P7', sales_order: automatic.order.id, status: 'Packed', ship_date: originalDate,
    });
    await s.records.update(mateo, 'shipment', automaticShipment.id, { status: 'Shipped' });
    const originalMove = (await find('stock_movement', 'shipment', automaticShipment.id))[0]!;
    const orderLine = (await find('sales_order_line', 'sales_order', automatic.order.id))[0]!;
    await s.records.update(admin, 'sales_order_line', orderLine.id, { quantity: 4 });
    await s.records.update(admin, 'inventory_item', automatic.item.id, { unit_cost: 20 });
    await s.records.update(mateo, 'shipment', automaticShipment.id, { ship_date: historicDate });

    const automaticMoves = await find('stock_movement', 'shipment', automaticShipment.id);
    expect(automaticMoves.map((m) => m.fields.movement_date).sort()).toEqual([originalDate, originalDate, historicDate].sort());
    expect((await s.records.get(admin, 'stock_movement', originalMove.id)).fields.movement_date).toBe(originalDate);
    expect(automaticMoves.filter((m) => m.fields.movement_date === originalDate).reduce((sum, m) => sum + Number(m.fields.quantity_change), 0)).toBe(0);
    expect(automaticMoves.filter((m) => m.fields.movement_date === historicDate).reduce((sum, m) => sum + Number(m.fields.quantity_change), 0)).toBe(-6);
    expect(await automatic.hand()).toBe(4);
    const automaticLedger = await ledger(automaticShipment.id);
    expect(automaticLedger.net).toEqual({ cogs: 45, inventory: -45 });
    expect(automaticLedger.entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe(originalDate);
    expect(automaticLedger.entries.find((e) => e.name.includes('#2'))?.fields.entry_date).toBe(historicDate);

    const manual = await stocked(10);
    const manualShipment = await s.records.create(mateo, 'shipment', {
      name: 'SHP-P8', sales_order: manual.order.id, status: 'Packed', ship_date: today(),
    });
    const manualMove = await s.records.create(mateo, 'stock_movement', {
      name: 'Two by hand', inventory_item: manual.item.id, type: 'Shipment', quantity: 2, movement_date: today(), shipment: manualShipment.id,
    });
    await s.records.update(mateo, 'shipment', manualShipment.id, { status: 'Shipped' });
    await s.records.update(admin, 'inventory_item', manual.item.id, { unit_cost: 20 });
    await s.records.update(mateo, 'shipment', manualShipment.id, { ship_date: historicDate });

    expect((await find('stock_movement', 'shipment', manualShipment.id)).map((m) => m.id)).toEqual([manualMove.id]);
    expect((await s.records.get(admin, 'stock_movement', manualMove.id)).fields.movement_date).toBe(today());
    expect(await manual.hand()).toBe(8);
    const manualLedger = await ledger(manualShipment.id);
    expect(manualLedger.net).toEqual({ cogs: 15, inventory: -15 });
    expect(manualLedger.entries.find((e) => e.name.includes('(reversal)'))?.fields.entry_date).toBe(today());
    expect(manualLedger.entries.find((e) => e.name.includes('#2'))?.fields.entry_date).toBe(historicDate);
    await reconciles();
  });

  it('dates stock returns on the original shipment date when correcting its order', async () => {
    const originalDate = '2024-01-15';
    const original = await stocked(10);
    const replacement = await stocked(10);
    await s.records.update(admin, 'inventory_item', replacement.item.id, { unit_cost: 12 });
    const shipment = await s.records.create(mateo, 'shipment', {
      name: 'SHP-P9', sales_order: original.order.id, status: 'Shipped', ship_date: originalDate,
    });

    await s.records.update(mateo, 'shipment', shipment.id, { sales_order: replacement.order.id });

    const movements = await find('stock_movement', 'shipment', shipment.id);
    expect(movements.every((m) => m.fields.movement_date === originalDate)).toBe(true);
    expect(movements.filter((m) => m.fields.inventory_item === original.item.id).reduce((sum, m) => sum + Number(m.fields.quantity_change), 0)).toBe(0);
    expect(movements.filter((m) => m.fields.inventory_item === replacement.item.id).reduce((sum, m) => sum + Number(m.fields.quantity_change), 0)).toBe(-6);
    expect(await original.hand()).toBe(10);
    expect(await replacement.hand()).toBe(4);
    const posted = await ledger(shipment.id);
    expect(posted.net).toEqual({ cogs: 72, inventory: -72 });
    expect(posted.entries).toHaveLength(3);
    expect(posted.entries.map((entry) => entry.fields.entry_date)).toEqual([originalDate, originalDate, originalDate]);
    await reconciles();
  });

  it('post nothing while the warehouse lacks an item for stocked goods, and post it all on retry', async () => {
    const { order, hand } = await stocked(10);
    const product = await s.records.create(admin, 'product', { name: 'Elsewhere only', list_price: 5, active: true });
    const warehouses = (await s.records.query(admin, 'warehouse', { pageSize: 100 })).records;
    const here = warehouses.find((w) => w.name === 'Austin Service Depot')!;
    const elsewhere = warehouses.find((w) => w.id !== here.id)!;
    await s.records.create(admin, 'inventory_item', { name: 'Elsewhere', product: product.id, warehouse: elsewhere.id, unit_cost: 1 });
    await s.records.create(admin, 'sales_order_line', { name: 'Missing', sales_order: order.id, product: product.id, quantity: 1, unit_price: 5 });

    const shipment = await s.records.create(mateo, 'shipment', { name: 'SHP-MISSING', sales_order: order.id, status: 'Shipped' });
    expect(await hand()).toBe(10);
    expect(await find('stock_movement', 'shipment', shipment.id)).toEqual([]);
    expect((await ledger(shipment.id)).entries).toEqual([]);
    expect((await s.posting.status(admin)).failed).toContainEqual(expect.objectContaining({
      recordId: shipment.id,
      error: expect.stringContaining('no inventory item for Elsewhere only'),
    }));

    await s.records.create(admin, 'inventory_item', { name: 'Here', product: product.id, warehouse: here.id, unit_cost: 1 });
    await s.posting.retry(admin);
    expect(await hand()).toBe(4);
    expect(await find('stock_movement', 'shipment', shipment.id)).toHaveLength(2);
    expect((await ledger(shipment.id)).net).toEqual({ cogs: 46, inventory: -46 });
    await reconciles();
  });

  it('do not ship an order twice when two shipments are sent at the same time', async () => {
    const { order, hand } = await stocked(20);
    await Promise.all(['SHP-P5', 'SHP-P6'].map((name) => s.records.create(mateo, 'shipment', { name, sales_order: order.id, status: 'Shipped' })));
    await s.posting.drain();
    expect(await hand()).toBe(14);
    await reconciles();
  });
});

describe('currency correction posting', () => {
  it('preserves fractional rounding across preceding booked payments', async () => {
    await enableEuro();
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1 });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 2 });
    const inv = await invoice({ name: 'INV-P-ROUNDING', invoice_date: '2025-03-01', currency_code: 'EUR' }, 0.01);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    const first = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-ROUNDING-FIRST', direction: 'Incoming', invoice: inv.id, amount: 0.01,
      currency_code: 'USD', payment_date: '2025-03-15',
    });
    const second = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-ROUNDING-SECOND', direction: 'Incoming', invoice: inv.id, amount: 0.01,
      currency_code: 'USD', payment_date: '2025-03-16',
    });

    const fx = (await s.posting.status(admin)).accounts.fx!;
    expect((await ledger(first.id)).net).toEqual({ cash: 0.01, receivable: -0.01 });
    expect((await ledger(second.id)).net).toEqual({ cash: 0.01, [fx]: -0.01 });
    expect((await ledger(inv.id)).net).toEqual({ receivable: 0.01, revenue: -0.01 });
  });

  it('keeps booked settlement conversions when a historical rate changes before another payment is reposted', async () => {
    await enableEuro();
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1.2 });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 1.2 });
    const inv = await invoice({ name: 'INV-P-SETTLEMENT-RATE', invoice_date: '2025-03-01', currency_code: 'EUR' }, 100);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    const first = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-SETTLEMENT-FIRST', direction: 'Incoming', invoice: inv.id, amount: 50,
      currency_code: 'USD', payment_date: '2025-03-15',
    });
    const second = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-SETTLEMENT-SECOND', direction: 'Incoming', invoice: inv.id, amount: 50,
      currency_code: 'USD', payment_date: '2025-03-16',
    });
    expect((await ledger(first.id)).net).toEqual({ cash: 50, receivable: -50 });

    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 2 });
    await s.records.update(benjamin, 'payment', second.id, { amount: 60 });

    expect((await ledger(first.id)).net).toEqual({ cash: 50, receivable: -50 });
    expect((await ledger(second.id)).net).toEqual({ cash: 60, receivable: -60 });
    expect((await s.posting.status(admin)).pending).toBe(0);
  });

  it('reports legacy foreign-currency payments when their settlement input cannot be recovered', async () => {
    await enableEuro();
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1.2 });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 1.2 });
    const inv = await invoice({ name: 'INV-P-LEGACY-SETTLEMENT', invoice_date: '2025-03-01', currency_code: 'EUR' }, 100);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    const first = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-LEGACY-SETTLEMENT', direction: 'Incoming', invoice: inv.id, amount: 50,
      currency_code: 'USD', payment_date: '2025-03-15',
    });
    const booked = await ledger(first.id);
    await forgetSettlementRate(first.id);

    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 2 });
    const second = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-AFTER-LEGACY', direction: 'Incoming', invoice: inv.id, amount: 50,
      currency_code: 'USD', payment_date: '2025-03-16',
    });

    expect((await ledger(first.id)).net).toEqual(booked.net);
    expect((await ledger(second.id)).entries).toEqual([]);
    expect((await s.posting.status(admin)).failed).toContainEqual(expect.objectContaining({
      recordId: second.id,
      error: expect.stringContaining('preceding legacy foreign-currency settlement rate was not recorded'),
    }));
    await s.db.run('DELETE FROM posting_queue WHERE record_id IN (?, ?)', [first.id, second.id]);
  });

  it('reposts payments when invoice currency changes at the same booked rate', async () => {
    await enableEuro();
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1.2 });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-15', rate: 1.2 });
    const inv = await invoice({ name: 'INV-P-CURRENCY', invoice_date: '2025-02-01', currency_code: 'USD' }, 100);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
    const payment = await s.records.create(benjamin, 'payment', {
      name: 'PAY-P-CURRENCY', direction: 'Incoming', invoice: inv.id, amount: 50,
      currency_code: 'EUR', payment_date: '2025-03-15',
    });
    expect((await ledger(payment.id)).net).toEqual({ receivable: -60, cash: 60 });

    await s.records.update(benjamin, 'invoice', inv.id, { currency_code: 'EUR' });

    const fx = (await s.posting.status(admin)).accounts.fx!;
    expect((await ledger(payment.id)).net).toEqual({ receivable: -50, cash: 60, [fx]: -10 });
    expect((await ledger(inv.id)).net).toEqual({ receivable: 100, revenue: -100 });
    expect((await s.posting.status(admin)).pending).toBe(0);
  });
});
