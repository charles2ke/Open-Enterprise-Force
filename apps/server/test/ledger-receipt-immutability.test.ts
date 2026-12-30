import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db, SqlParam } from '../src/db/database.ts';
import type { Principal } from '../src/platform/principal.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';

let s: Services;
let admin: Principal;
let account: string;
let purchaseOrder: string;
let item: string;

beforeAll(async () => {
  s = await createTestServices();
  admin = await principal(s, 'admin');
  account = (await s.records.query(admin, 'gl_account', { pageSize: 1 })).records[0]!.id;
  purchaseOrder = (await s.records.query(admin, 'purchase_order', { pageSize: 1 })).records[0]!.id;
  item = (await s.records.query(admin, 'inventory_item', { pageSize: 1 })).records[0]!.id;
});
afterAll(() => s?.close());

const create = (object: string, fields: Record<string, unknown>) => s.records.create(admin, object, fields, { silent: true });
const entry = (name: string) => create('journal_entry', { name, entry_date: '2025-01-01' });
const line = (parent: string, name: string, amount: Record<string, number>) =>
  create('journal_line', { name, journal_entry: parent, gl_account: account, ...amount });
const receipt = (name: string) => create('goods_receipt', {
  name, purchase_order: purchaseOrder, inventory_item: item, quantity: 3, received_date: '2025-01-01',
});

async function balanced(name: string) {
  const e = await entry(name);
  const debit = await line(e.id, 'Debit', { debit: 10 });
  await line(e.id, 'Credit', { credit: 10 });
  return { e, debit };
}

describe('ledger and receipt immutability', () => {
  it('deletes an unrelated record with no referencing fields exactly once', async () => {
    await s.metadata.createCustomObject({ apiName: 'isolated_record', label: 'Isolated Record' });
    const referencing = s.metadata.referencingFields.bind(s.metadata);
    const spy = vi.spyOn(s.metadata, 'referencingFields').mockImplementation((object) => object === 'isolated_record' ? [] : referencing(object));
    try {
      const r = await create('isolated_record', { name: 'Isolated' });
      expect(await s.records.delete(admin, 'isolated_record', r.id, { silent: true })).toEqual({ deleted: 1 });
      expect(await s.records.getRaw(r.id)).toBeUndefined();
      const history = await s.db.all<{ event: string }>("SELECT event FROM record_history WHERE record_id = ? AND event = 'deleted'", [r.id]);
      expect(history).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('does not clear a lookup reparented while deletion was planning', async () => {
    await s.metadata.createCustomObject({ apiName: 'race_parent', label: 'Race Parent' });
    await s.metadata.createCustomObject({ apiName: 'race_child', label: 'Race Child' });
    await s.metadata.addField('race_child', { apiName: 'parent', label: 'Parent', type: 'lookup', referenceTo: 'race_parent' });
    const oldParent = await create('race_parent', { name: 'Old' });
    const newParent = await create('race_parent', { name: 'New' });
    const child = await create('race_child', { name: 'Child', parent: oldParent.id });
    if (s.db.dialect !== 'postgres') {
      await s.records.update(admin, 'race_child', child.id, { parent: newParent.id }, { silent: true });
      await s.records.delete(admin, 'race_parent', oldParent.id, { silent: true });
    } else {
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
              if (sql.includes('FOR UPDATE') && params?.[0] === child.id) {
                entered();
                await gate;
              }
              return target.get(sql, params);
            };
          },
        })), opts);
      };
      try {
        const deletion = s.records.delete(admin, 'race_parent', oldParent.id, { silent: true });
        await inside;
        await s.records.update(admin, 'race_child', child.id, { parent: newParent.id }, { silent: true });
        release();
        await deletion;
      } finally {
        release();
        s.db.transaction = original;
      }
    }
    expect((await s.records.get(admin, 'race_child', child.id)).fields.parent).toBe(newParent.id);
  });

  it('holds the referencing row lock between the lookup check and clearing it on PostgreSQL', async () => {
    if (s.db.dialect !== 'postgres') return;
    await s.metadata.createCustomObject({ apiName: 'locked_parent', label: 'Locked Parent' });
    await s.metadata.createCustomObject({ apiName: 'locked_child', label: 'Locked Child' });
    await s.metadata.addField('locked_child', { apiName: 'parent', label: 'Parent', type: 'lookup', referenceTo: 'locked_parent' });
    const oldParent = await create('locked_parent', { name: 'Old' });
    const newParent = await create('locked_parent', { name: 'New' });
    const child = await create('locked_child', { name: 'Child', parent: oldParent.id });
    let entered!: () => void;
    let attempted!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const attempting = new Promise<void>((resolve) => { attempted = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const original = s.db.transaction.bind(s.db);
    let first = true;
    s.db.transaction = async <T>(fn: (tx: Db) => Promise<T>, opts?: { snapshot?: boolean }) => {
      const isDeletion = first;
      first = false;
      return original((tx) => fn(new Proxy(tx, {
        get(target, prop, receiver) {
          if (prop !== 'run') return Reflect.get(target, prop, receiver);
          return async (sql: string, params?: SqlParam[]) => {
            if (isDeletion && sql.startsWith('UPDATE records SET name = ?, data = ?') && params?.[3] === child.id) {
              entered();
              await gate;
            } else if (!isDeletion && sql.startsWith('UPDATE records SET name = ?, owner_id = ?') && params?.[6] === child.id) {
              attempted();
            }
            return target.run(sql, params);
          };
        },
      })), opts);
    };
    try {
      const deletion = s.records.delete(admin, 'locked_parent', oldParent.id, { silent: true });
      await inside;
      let settled = false;
      const reparent = s.records.update(admin, 'locked_child', child.id, { parent: newParent.id }, { silent: true }).then(() => { settled = true; });
      await attempting;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(settled).toBe(false);
      release();
      await Promise.all([deletion, reparent]);
      expect((await s.records.get(admin, 'locked_child', child.id)).fields.parent).toBe(newParent.id);
    } finally {
      release();
      s.db.transaction = original;
    }
  });

  it('blocks line creation, updates, both reparenting directions, and cascade deletion for posted entries', async () => {
    const { e, debit } = await balanced('Locked entry');
    const draft = await entry('Other entry');
    const draftLine = await line(draft.id, 'Draft', { debit: 4 });
    await s.records.update(admin, 'journal_entry', e.id, { status: 'Posted' }, { silent: true });
    await expect(line(e.id, 'Extra', { debit: 1 })).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.update(admin, 'journal_line', debit.id, { debit: 11 })).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.update(admin, 'journal_line', debit.id, { journal_entry: draft.id })).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.update(admin, 'journal_line', draftLine.id, { journal_entry: e.id })).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.delete(admin, 'journal_line', debit.id)).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.delete(admin, 'journal_entry', e.id)).rejects.toThrow(/posted journal entry/i);
    await expect(s.records.delete(admin, 'gl_account', account)).rejects.toThrow(/posted journal entry/i);
    expect((await s.records.get(admin, 'journal_entry', e.id)).fields).toMatchObject({ status: 'Posted', total_debit: 10, total_credit: 10 });
    expect((await s.records.get(admin, 'journal_line', debit.id)).fields.journal_entry).toBe(e.id);
    await s.records.update(admin, 'journal_line', draftLine.id, { debit: 5 }, { silent: true });
    await s.records.delete(admin, 'journal_entry', draft.id, { silent: true });
  });

  it('protects receipts, including after a movement is changed, unlinked or deleted', async () => {
    const r = await receipt('Receipt to process');
    await expect(s.records.update(admin, 'goods_receipt', r.id, { quantity: 4 })).rejects.toThrow(/goods receipt/i);
    const m = await create('stock_movement', { name: 'Receipt movement', inventory_item: item, type: 'Receipt', quantity: 3, movement_date: '2025-01-01', goods_receipt: r.id });
    await expect(s.records.update(admin, 'goods_receipt', r.id, { quantity: 9 })).rejects.toThrow(/goods receipt/i);
    await expect(s.records.delete(admin, 'goods_receipt', r.id)).rejects.toThrow(/goods receipt/i);
    await s.records.update(admin, 'stock_movement', m.id, { quantity: 4, goods_receipt: null }, { silent: true });
    await s.records.delete(admin, 'stock_movement', m.id, { silent: true });
    const linked = await create('stock_movement', { name: 'Linked movement', inventory_item: item, type: 'Receipt', quantity: 3, movement_date: '2025-01-01', goods_receipt: r.id });
    await s.records.delete(admin, 'stock_movement', linked.id, { silent: true });
    await expect(s.records.update(admin, 'goods_receipt', r.id, { quantity: 5 })).rejects.toThrow(/goods receipt/i);
    await expect(s.records.delete(admin, 'goods_receipt', r.id)).rejects.toThrow(/goods receipt/i);
    await expect(s.records.delete(admin, 'inventory_item', item)).rejects.toThrow(/goods receipt/i);
    expect((await s.records.get(admin, 'goods_receipt', r.id)).fields.quantity).toBe(3);
    const unprocessed = await receipt('Unprocessed');
    await expect(s.records.delete(admin, 'goods_receipt', unprocessed.id, { silent: true })).rejects.toThrow(/goods receipt/i);
  });

  it('blocks deleting an inventory item whose cascade includes automatically posted shipment movements', async () => {
    const warehouse = (await s.records.query(admin, 'warehouse', { pageSize: 1 })).records[0]!;
    const customer = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
    const product = await create('product', { name: `Cascade protection ${Date.now()}`, list_price: 20, active: true });
    const inventory = await create('inventory_item', {
      name: `${product.name} · test`, product: product.id, warehouse: warehouse.id, unit_cost: 7.5,
    });
    await create('stock_movement', {
      name: 'Opening stock', inventory_item: inventory.id, type: 'Receipt', quantity: 5, movement_date: '2025-01-01',
    });
    const order = await create('sales_order', {
      name: `Cascade protection ${Date.now()}`, account: customer.id, status: 'Confirmed', warehouse: warehouse.id, order_date: '2025-01-01',
    });
    await create('sales_order_line', { name: 'Test item', sales_order: order.id, product: product.id, quantity: 2, unit_price: 20 });
    const shipment = await create('shipment', { name: `Cascade protection ${Date.now()}`, sales_order: order.id, status: 'Packed' });
    await s.records.update(admin, 'shipment', shipment.id, { status: 'Shipped' }, { silent: true });
    await s.posting.drain();

    const postings = await s.db.all<{ record_id: string; kind: string }>(
      'SELECT record_id, kind FROM posting_records WHERE source_id = ? ORDER BY kind, record_id',
      [shipment.id],
    );
    expect(postings.map((row) => row.kind)).toEqual(expect.arrayContaining(['gl', 'stock']));
    const movementId = postings.find((row) => row.kind === 'stock')!.record_id;
    await expect(s.records.delete(admin, 'inventory_item', inventory.id, { silent: true }))
      .rejects.toThrow(/stock movement was posted automatically/i);

    expect(await s.records.getRaw(inventory.id)).toBeDefined();
    expect(await s.records.getRaw(movementId)).toBeDefined();
    expect((await s.records.get(admin, 'shipment', shipment.id)).fields.status).toBe('Shipped');
    for (const posting of postings.filter((row) => row.kind === 'gl')) {
      expect(await s.records.getRaw(posting.record_id)).toBeDefined();
    }
    expect(await s.db.all('SELECT record_id, kind FROM posting_records WHERE source_id = ? ORDER BY kind, record_id', [shipment.id]))
      .toEqual(postings);
  });

  it('serializes posting against a concurrent line insertion and revalidates the latest totals', async () => {
    const { e } = await balanced('Posting race');
    let entered!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const insert = s.records.create(admin, 'journal_line', { name: 'Racing', journal_entry: e.id, gl_account: account, debit: 1 }, {
      silent: true, afterInsert: async () => { entered(); await gate; },
    });
    await inside;
    const posting = s.records.update(admin, 'journal_entry', e.id, { status: 'Posted' }, { silent: true });
    const postingRejected = expect(posting).rejects.toThrow(/debits must equal credits/i);
    release();
    await insert;
    await postingRejected;
    expect((await s.records.get(admin, 'journal_entry', e.id)).fields).toMatchObject({ status: 'Draft', total_debit: 11, total_credit: 10 });
  });

  it('rejects a line insertion that was validated before concurrent posting committed', async () => {
    const { e } = await balanced('Posting wins race');
    let entered!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const original = s.db.transaction.bind(s.db);
    s.db.transaction = async <T>(fn: (tx: Db) => Promise<T>, opts?: { snapshot?: boolean }) => original(async (tx) => {
      const proxy = new Proxy(tx, {
        get(target, prop, receiver) {
          if (prop !== 'run') return Reflect.get(target, prop, receiver);
          return async (sql: string, params?: SqlParam[]) => {
            const result = await target.run(sql, params);
            if (sql.startsWith('UPDATE records SET name') && params?.[6] === e.id && String(params[2]).includes('"Posted"')) {
              entered();
              await gate;
            }
            return result;
          };
        },
      });
      return fn(proxy);
    }, opts);
    try {
      const posting = s.records.update(admin, 'journal_entry', e.id, { status: 'Posted' }, { silent: true });
      await inside;
      const insertion = line(e.id, 'Late line', { debit: 1 });
      const insertionRejected = expect(insertion).rejects.toThrow(/posted journal entry/i);
      release();
      await posting;
      await insertionRejected;
      expect((await s.records.get(admin, 'journal_entry', e.id)).fields).toMatchObject({ status: 'Posted', total_debit: 10, total_credit: 10 });
    } finally {
      release();
      s.db.transaction = original;
    }
  });

  it('rechecks both parents when a reparent races with posting', async () => {
    for (const postingSource of [true, false]) {
      const source = await balanced(`Source ${postingSource}`);
      const destination = await balanced(`Destination ${postingSource}`);
      let entered!: () => void;
      let release!: () => void;
      const inside = new Promise<void>((resolve) => { entered = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const original = s.db.transaction.bind(s.db);
      let first = true;
      s.db.transaction = async <T>(fn: (tx: Db) => Promise<T>, opts?: { snapshot?: boolean }) => {
        if (first) {
          first = false;
          entered();
          await gate;
        }
        return original(fn, opts);
      };
      try {
        const move = s.records.update(admin, 'journal_line', source.debit.id, { journal_entry: destination.e.id }, { silent: true });
        const moveRejected = expect(move).rejects.toThrow(/posted journal entry/i);
        await inside;
        await s.records.update(admin, 'journal_entry', postingSource ? source.e.id : destination.e.id, { status: 'Posted' }, { silent: true });
        release();
        await moveRejected;
        expect((await s.records.get(admin, 'journal_line', source.debit.id)).fields.journal_entry).toBe(source.e.id);
      } finally {
        release();
        s.db.transaction = original;
      }
    }
  });

  it('rechecks cascaded lines after locking a concurrently posted entry on PostgreSQL', async () => {
    if (s.db.dialect !== 'postgres') return;
    const { e } = await balanced('Cascade posting race');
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
            if (sql.includes('FOR UPDATE')) {
              entered();
              await gate;
            }
            return target.get(sql, params);
          };
        },
      })), opts);
    };
    try {
      const deletion = s.records.delete(admin, 'journal_entry', e.id, { silent: true });
      const rejected = expect(deletion).rejects.toThrow(/posted journal entry/i);
      await inside;
      await s.records.update(admin, 'journal_entry', e.id, { status: 'Posted' }, { silent: true });
      release();
      await rejected;
      expect((await s.records.get(admin, 'journal_entry', e.id)).fields.status).toBe('Posted');
    } finally {
      release();
      s.db.transaction = original;
    }
  });

  it('does not block writes to a different journal entry on PostgreSQL', async () => {
    if (s.db.dialect !== 'postgres') return;
    const first = await entry('Independent first');
    const second = await entry('Independent second');
    let entered!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const pending = s.records.create(admin, 'journal_line', { name: 'First', journal_entry: first.id, gl_account: account, debit: 1 }, {
      silent: true, afterInsert: async () => { entered(); await gate; },
    });
    await inside;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const completed = await Promise.race([
        line(second.id, 'Second', { debit: 1 }).then(() => true),
        new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 2000); }),
      ]);
      expect(completed).toBe(true);
    } finally {
      if (timer) clearTimeout(timer);
      release();
      await pending;
    }
  });

  it('checks processing after a concurrent stock movement commits', async () => {
    const r = await receipt('Receipt race');
    let entered!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const processing = s.records.create(admin, 'stock_movement', { name: 'Processing', inventory_item: item, type: 'Receipt', quantity: 3, movement_date: '2025-01-01', goods_receipt: r.id }, {
      silent: true, afterInsert: async () => { entered(); await gate; },
    });
    await inside;
    const edit = s.records.update(admin, 'goods_receipt', r.id, { quantity: 8 }, { silent: true });
    const editRejected = expect(edit).rejects.toThrow(/goods receipt/i);
    release();
    await processing;
    await editRejected;
    expect((await s.records.get(admin, 'goods_receipt', r.id)).fields.quantity).toBe(3);
  });

  it('does not impose ERP guards on custom objects with the same API names', async () => {
    const custom = await createTestServices();
    try {
      const actor = await principal(custom, 'admin');
      const lineDef = custom.metadata.require('journal_line');
      const entryDef = custom.metadata.require('journal_entry');
      const receiptDef = custom.metadata.require('goods_receipt');
      const posted = (await custom.records.query(actor, 'journal_entry', {
        filters: { match: 'all', rules: [{ field: 'status', op: 'eq', value: 'Posted' }] }, pageSize: 1,
      })).records[0]!;
      const gl = (await custom.records.query(actor, 'gl_account', { pageSize: 1 })).records[0]!;
      for (const customObject of ['journal_line', 'journal_entry']) {
        await custom.metadata.saveObject({ ...lineDef, isCustom: customObject === 'journal_line' });
        await custom.metadata.saveObject({ ...entryDef, isCustom: customObject === 'journal_entry' });
        const l = await custom.records.create(actor, 'journal_line', { name: 'Custom', journal_entry: posted.id, gl_account: gl.id, debit: 1 }, { silent: true });
        await custom.records.update(actor, 'journal_line', l.id, { debit: 2 }, { silent: true });
        await custom.records.delete(actor, 'journal_line', l.id, { silent: true });
      }
      await custom.metadata.saveObject({ ...receiptDef, isCustom: true });
      const po = (await custom.records.query(actor, 'purchase_order', { pageSize: 1 })).records[0]!;
      const inventory = (await custom.records.query(actor, 'inventory_item', { pageSize: 1 })).records[0]!;
      const r = await custom.records.create(actor, 'goods_receipt', { name: 'Custom', purchase_order: po.id, inventory_item: inventory.id, quantity: 1, received_date: '2025-01-01' }, { silent: true });
      await custom.records.update(actor, 'goods_receipt', r.id, { quantity: 2 }, { silent: true });
      await custom.records.delete(actor, 'goods_receipt', r.id, { silent: true });
    } finally {
      await custom.close();
    }
  });
});
