import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SalesService } from '../src/modules/sales.ts';
import type { Principal } from '../src/platform/principal.ts';
import type { Services } from '../src/services.ts';
import { AppError } from '../src/util.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

let s: Services;
let maria: Principal;

beforeAll(async () => {
  s = await createTestServices();
  maria = await principal(s, 'maria');
});
afterAll(() => s?.close());

describe('automations', () => {
  it('runs only when conditions match, renders templates and logs each run', async () => {
    const auto = await s.automations.create(
      {
        name: 'Flag enterprise accounts',
        description: '',
        object: 'account',
        trigger: { type: 'created' },
        conditions: { match: 'all', rules: [{ field: 'employees', op: 'gt', value: 1000 }] },
        actions: [{ type: 'update_record', fields: { description: 'Enterprise: {{record.employees}} employees' } }],
        active: true,
      },
      null,
    );
    const big = await s.records.create(maria, 'account', { name: 'Huge Co', employees: 5000 });
    const small = await s.records.create(maria, 'account', { name: 'Tiny Co', employees: 5 });
    expect(big.fields.description).toBe('Enterprise: 5000 employees');
    expect(small.fields.description).toBeUndefined();
    expect((await s.automations.runs({ automationId: auto.id })).map((r) => [r.recordId, r.status])).toEqual([[big.id, 'success']]);
  });

  it('stops runaway automation chains', async () => {
    // Each run edits the record again, which would retrigger itself forever without the depth limit.
    await s.automations.create(
      {
        name: 'Ping-pong',
        description: '',
        object: 'account',
        trigger: { type: 'saved', watchFields: ['employees'] },
        conditions: { match: 'all', rules: [{ field: 'name', op: 'starts_with', value: 'Loop' }] },
        actions: [{ type: 'update_record', fields: { employees: '{{BLANKVALUE(record.employees, 0) + 1}}' } }],
        active: true,
      },
      null,
    );
    const rec = await s.records.create(maria, 'account', { name: 'Loop Co', employees: 0 });
    expect(rec.fields.employees).toBeGreaterThan(0);
    expect(rec.fields.employees).toBeLessThanOrEqual(5);
  });
});

describe('approvals', () => {
  it('routes time off to the manager and deducts approved vacation from the PTO balance', async () => {
    const noahUser = await demoUser(s, 'noah');
    const noah = await principal(s, 'noah');
    const hannah = await principal(s, 'hannah');
    const emp = (await s.records.query(hannah, 'employee', { filters: { match: 'all', rules: [{ field: 'user', op: 'eq', value: noahUser.id }] } })).records[0]!;
    const balance = Number(emp.fields.pto_balance);

    const req = await s.records.create(noah, 'time_off_request', { employee: emp.id, type: 'Vacation', start_date: '2031-06-02', end_date: '2031-06-04' });
    expect(req.fields.days).toBe(3);
    const approval = await s.approvals.submit(noah, req.id, { comment: 'Family trip' });
    expect((await s.records.get(noah, 'time_off_request', req.id)).fields.status).toBe('Submitted');
    await expect(s.approvals.submit(noah, req.id)).rejects.toBeInstanceOf(AppError);

    const approver = await s.users.principalForUser(approval.approverId);
    expect(approval.approverId).not.toBe(noahUser.id);
    expect((await s.approvals.listRequests(approver, { scope: 'to_me', status: 'pending' })).map((r) => r.id)).toContain(approval.id);
    await expect(s.approvals.decide(noah, approval.id, 'approve')).rejects.toBeInstanceOf(AppError);

    await s.approvals.decide(approver, approval.id, 'approve', 'Enjoy!');
    expect((await s.records.get(noah, 'time_off_request', req.id)).fields.status).toBe('Approved');
    expect((await s.records.get(hannah, 'employee', emp.id)).fields.pto_balance).toBe(balance - 3);
    await expect(s.approvals.decide(approver, approval.id, 'approve')).rejects.toBeInstanceOf(AppError);
  });

  it('auto-submits big discounts and applies reject actions so the record can be resubmitted', async () => {
    const james = await principal(s, 'james');
    const quote = await s.records.create(james, 'quote', { name: 'Discounted quote', discount: 30 });
    // The "Auto-submit large discounts" automation submits it for approval on save.
    expect(quote.fields.status).toBe('In Review');
    const [pending] = await s.approvals.listRequests(james, { scope: 'mine', status: 'pending', recordId: quote.id });
    expect(pending?.processName).toBe('Quote discount approval');
    const approver = await s.users.principalForUser(pending!.approverId);
    await s.approvals.decide(approver, pending!.id, 'reject', 'Too steep');
    expect((await s.records.get(james, 'quote', quote.id)).fields.status).toBe('Rejected');
    expect((await s.approvals.submit(james, quote.id)).status).toBe('pending');
  });
});

describe('sales', () => {
  it('converts a lead into an account, contact and opportunity exactly once', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Cora', last_name: 'Vert', company: 'Conversion Labs', email: 'cora@conversionlabs.example', status: 'Qualified' });
    const result = await s.sales.convertLead(maria, lead.id, { createOpportunity: true });
    expect(result.account.name).toBe('Conversion Labs');
    expect(result.contact).toMatchObject({ name: 'Cora Vert', fields: { account: result.account.id, email: 'cora@conversionlabs.example' } });
    expect(result.opportunity?.fields.account).toBe(result.account.id);
    expect((await s.records.get(maria, 'lead', lead.id)).fields).toMatchObject({ status: 'Converted', converted_account: result.account.id });
    await expect(s.sales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
  });

  it('rejects concurrent conversions across service instances without creating extra records', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Connie', last_name: 'Current', company: 'Concurrent Labs', status: 'Qualified' });
    const otherSales = new SalesService(s.db, s.metadata, s.records);
    let resume!: () => void;
    let started!: () => void;
    const paused = new Promise<void>((resolve) => (started = resolve));
    const proceed = new Promise<void>((resolve) => (resume = resolve));
    const create = s.records.create.bind(s.records);
    const spy = vi.spyOn(s.records, 'create').mockImplementation(async (...args) => {
      if (args[1] === 'account') {
        started();
        await proceed;
      }
      return create(...args);
    });
    const first = s.sales.convertLead(maria, lead.id);
    try {
      await paused;
      try {
        await expect(otherSales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
      } finally {
        resume();
      }
      const result = await first;
      const filter = (field: string, value: string) => ({ match: 'all' as const, rules: [{ field, op: 'eq' as const, value }] });
      expect((await s.records.query(maria, 'account', { filters: filter('name', 'Concurrent Labs') })).total).toBe(1);
      expect((await s.records.query(maria, 'contact', { filters: filter('account', result.account.id) })).total).toBe(1);
      expect((await s.records.query(maria, 'opportunity', { filters: filter('account', result.account.id) })).total).toBe(1);
      expect((await s.records.get(maria, 'lead', lead.id)).fields).toMatchObject({
        status: 'Converted', converted_account: result.account.id, converted_contact: result.contact.id, converted_opportunity: result.opportunity?.id,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('retains the claim and partial records when conversion fails', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Retry', last_name: 'Lead', company: 'Retry Labs', status: 'Qualified' });
    const create = s.records.create.bind(s.records);
    const spy = vi.spyOn(s.records, 'create').mockImplementation(async (...args) => {
      if (args[1] === 'contact') throw new Error('Contact creation failed');
      return create(...args);
    });
    try {
      await expect(s.sales.convertLead(maria, lead.id)).rejects.toThrow('Contact creation failed');
    } finally {
      spy.mockRestore();
    }
    const accounts = await s.records.query(maria, 'account', { filters: { match: 'all', rules: [{ field: 'name', op: 'eq', value: 'Retry Labs' }] } });
    expect(accounts.total).toBe(1);
    expect((await s.records.get(maria, 'lead', lead.id)).fields.status).toBe('Qualified');
    expect(await s.db.get('SELECT lead_id FROM lead_conversion_claims WHERE lead_id = ?', [lead.id])).toBeDefined();
    await expect(s.sales.convertLead(maria, lead.id)).rejects.toThrow('previous conversion left records');
    await s.records.delete(maria, 'account', accounts.records[0]!.id);
    expect((await s.sales.convertLead(maria, lead.id)).contact.name).toBe('Retry Lead');
  });

  it('preserves edited or referenced partial records from an interrupted conversion', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Crash', last_name: 'Lead', company: 'Crash Labs', status: 'Qualified' });
    const orphan = await s.records.create(maria, 'account', { name: 'Crash Labs' });
    const claim = (at: string | null) => s.db.run("INSERT INTO lead_conversion_claims (lead_id, token, claimed_at, created) VALUES (?, 'dead', ?, ?)", [lead.id, at, JSON.stringify([orphan.id])]);
    await claim(new Date().toISOString());
    await expect(s.sales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
    await s.records.update(maria, 'account', orphan.id, { description: 'Edited after interruption' });
    const contact = await s.records.create(maria, 'contact', { last_name: 'Reference', account: orphan.id });
    await s.db.run('UPDATE lead_conversion_claims SET claimed_at = ? WHERE lead_id = ?', [new Date(Date.now() - 10 * 60_000).toISOString(), lead.id]);
    const results = await Promise.allSettled([s.sales.convertLead(maria, lead.id), s.sales.convertLead(maria, lead.id)]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect((await s.records.get(maria, 'account', orphan.id)).fields.description).toBe('Edited after interruption');
    expect((await s.records.get(maria, 'contact', contact.id)).fields.account).toBe(orphan.id);
    expect(await s.db.get('SELECT lead_id FROM lead_conversion_claims WHERE lead_id = ?', [lead.id])).toBeDefined();
    await s.records.delete(maria, 'contact', contact.id);
    await s.records.delete(maria, 'account', orphan.id);
    const converted = await s.sales.convertLead(maria, lead.id);

    // The lead was marked converted but the claim stayed: its records are kept.
    await s.db.run("INSERT INTO lead_conversion_claims (lead_id, created) VALUES (?, ?)", [lead.id, JSON.stringify([converted.account.id])]);
    await expect(s.sales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
    await s.records.get(maria, 'account', converted.account.id);
    expect(await s.db.get('SELECT lead_id FROM lead_conversion_claims WHERE lead_id = ?', [lead.id])).toBeUndefined();
  });

  it('fences the final lead update when another conversion takes its claim', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Fence', last_name: 'Lead', company: 'Fence Labs', status: 'Qualified' });
    const update = s.records.update.bind(s.records);
    const spy = vi.spyOn(s.records, 'update').mockImplementation(async (...args) => {
      if (args[1] === 'lead' && args[2] === lead.id) {
        await s.db.run("UPDATE lead_conversion_claims SET token = 'replacement' WHERE lead_id = ?", [lead.id]);
      }
      return update(...args);
    });
    try {
      await expect(s.sales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
      expect((await s.records.get(maria, 'lead', lead.id)).fields.status).toBe('Qualified');
      expect(await s.db.get('SELECT token FROM lead_conversion_claims WHERE lead_id = ?', [lead.id])).toEqual({ token: 'replacement' });
    } finally {
      spy.mockRestore();
    }
  });

  it('does not take over a stale claim after its heartbeat advances', async () => {
    const lead = await s.records.create(maria, 'lead', { first_name: 'Heartbeat', last_name: 'Lead', company: 'Heartbeat Labs', status: 'Qualified' });
    const orphan = await s.records.create(maria, 'account', { name: 'Heartbeat Labs' });
    await s.db.run("INSERT INTO lead_conversion_claims (lead_id, token, claimed_at, created) VALUES (?, 'active', ?, ?)", [
      lead.id,
      new Date(Date.now() - 10 * 60_000).toISOString(),
      JSON.stringify([orphan.id]),
    ]);

    const run = s.db.run.bind(s.db);
    const heartbeat = new Date().toISOString();
    const spy = vi.spyOn(s.db, 'run').mockImplementation(async (sql, params) => {
      if (sql.startsWith('UPDATE lead_conversion_claims SET token =')) {
        await run('UPDATE lead_conversion_claims SET claimed_at = ? WHERE lead_id = ?', [heartbeat, lead.id]);
      }
      return run(sql, params);
    });
    try {
      await expect(s.sales.convertLead(maria, lead.id)).rejects.toMatchObject({ status: 409 });
      expect(await s.db.get('SELECT token, claimed_at FROM lead_conversion_claims WHERE lead_id = ?', [lead.id])).toEqual({ token: 'active', claimed_at: heartbeat });
      await expect(s.records.get(maria, 'account', orphan.id)).resolves.toBeDefined();
    } finally {
      spy.mockRestore();
      await s.db.run('DELETE FROM lead_conversion_claims WHERE lead_id = ?', [lead.id]);
      await s.records.delete(maria, 'account', orphan.id);
    }
  });
});

describe('dashboards', () => {
  it('unsets an app home dashboard when the dashboard is deleted', async () => {
    const admin = await principal(s, 'admin');
    const [report] = await s.analytics.listReports();
    const dashboard = await s.analytics.createDashboard({ name: 'Temp', description: '', app: null, widgets: [{ reportId: report!.id, title: 'One', size: 1 }] }, null);
    const { id: _id, ...sales } = await s.apps.get('sales');
    await s.apps.save(admin, { ...sales, id: 'sales', dashboardId: dashboard.id });
    expect((await s.apps.get('sales')).dashboardId).toBe(dashboard.id);

    await s.analytics.deleteDashboard(dashboard.id);
    expect((await s.apps.get('sales')).dashboardId).toBeNull();
  });
});
