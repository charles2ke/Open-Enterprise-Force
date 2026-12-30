import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DashboardInput, ReportInput } from '../analytics/reports.ts';
import type { JoinedTableInput } from '@titoforce/shared';
import { objectPermission, type Principal } from '../platform/principal.ts';
import type { Services } from '../services.ts';
import { forbidden } from '../util.ts';
import { intParam, params, parse, parsePatch, principalOf, query } from './http.ts';
import * as schemas from './schemas.ts';

export function analyticsRoutes(app: FastifyInstance, s: Services): void {
  // Reports and dashboards are shared org-wide, so changing them needs setup or automation rights.
  const analyst = (req: FastifyRequest): Principal => {
    const p = principalOf(req);
    if (p.permissions && !p.permissions.setup && !p.permissions.manageAutomations) throw forbidden('You cannot manage reports and dashboards');
    return p;
  };

  // ---------- reports ----------

  app.get('/api/reports', async (req) => {
    const p = principalOf(req);
    const reports = await s.analytics.listReports(query(req).app || undefined);
    return reports.filter((r) => s.metadata.get(r.object) && objectPermission(p, r.object).read !== 'none');
  });

  /** Runs a saved report with the caller's record access. */
  app.get('/api/reports/:id', async (req) => s.analytics.runReport(principalOf(req), params(req).id!, query(req).deferLabelLimit === '1'));

  /** Runs an unsaved report definition (report builder preview). */
  app.post('/api/reports/preview', async (req) => {
    const spec = parse(schemas.reportPreview, req.body);
    return s.analytics.aggregate(principalOf(req), spec.object, spec, query(req).deferLabelLimit === '1');
  });

  app.post('/api/reports', async (req, reply) => {
    const p = analyst(req);
    const created = await s.analytics.createReport(parse(schemas.report, req.body) as ReportInput, p.userId);
    reply.code(201);
    return created;
  });

  app.patch('/api/reports/:id', async (req) => {
    analyst(req);
    return s.analytics.updateReport(params(req).id!, parsePatch(schemas.report, req.body) as Partial<ReportInput>);
  });

  app.delete('/api/reports/:id', async (req) => {
    analyst(req);
    await s.analytics.deleteReport(params(req).id!);
    return { ok: true };
  });

  // ---------- joined tables ----------

  // Joined tables can join several objects, so each user also gets per-route limits on top of the API-wide one
  // (running them, the editor's preview included, and changing them).
  const reads = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
  const changes = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  app.get('/api/joined-tables', reads, async (req) => {
    const p = principalOf(req);
    return (await s.joinedTables.list()).filter((t) => s.joinedTables.canRead(p, t));
  });

  app.get('/api/joined-tables/:id', reads, async (req) => {
    const p = principalOf(req);
    const table = await s.joinedTables.get(params(req).id!);
    if (!s.joinedTables.canRead(p, table)) throw forbidden('You do not have access to every object of this table');
    return table;
  });

  /** Rows of a saved joined table, read with the caller's record and field access. */
  app.get('/api/joined-tables/:id/data', reads, async (req) => {
    const p = principalOf(req);
    const q = query(req);
    const table = await s.joinedTables.get(params(req).id!);
    return s.joinedTables.run(p, table, {
      page: intParam(q.page, 1, 1, 100_000),
      pageSize: intParam(q.pageSize, 50, 1, 500),
      sort: q.sort ? { column: q.sort, dir: q.dir === 'desc' ? 'desc' : 'asc' } : undefined,
    });
  });

  /** Runs an unsaved joined table definition (editor preview). */
  app.post('/api/joined-tables/preview', reads, async (req) => {
    const p = analyst(req);
    const body = parse(schemas.joinedTablePreview, req.body);
    const table = s.joinedTables.validate(body.table as JoinedTableInput);
    const now = new Date().toISOString();
    return s.joinedTables.run(p, { ...table, id: '', createdAt: now, updatedAt: now }, { page: body.page, pageSize: body.pageSize ?? 25 });
  });

  app.post('/api/joined-tables', changes, async (req, reply) => {
    const p = analyst(req);
    const created = await s.joinedTables.create(parse(schemas.joinedTable, req.body) as JoinedTableInput, p.userId);
    reply.code(201);
    return created;
  });

  app.patch('/api/joined-tables/:id', changes, async (req) => {
    analyst(req);
    return s.joinedTables.update(params(req).id!, parsePatch(schemas.joinedTable, req.body) as Partial<JoinedTableInput>);
  });

  app.delete('/api/joined-tables/:id', changes, async (req) => {
    analyst(req);
    await s.joinedTables.delete(params(req).id!);
    return { ok: true };
  });

  // ---------- dashboards ----------

  app.get('/api/dashboards', reads, async (req) => {
    principalOf(req);
    return s.analytics.listDashboards();
  });

  /** Dashboard with every widget's report evaluated for the caller (widgets fail individually). */
  app.get('/api/dashboards/:id', reads, async (req) => s.analytics.renderDashboard(principalOf(req), params(req).id!, query(req).deferLabelLimit === '1'));

  app.post('/api/dashboards', async (req, reply) => {
    const p = analyst(req);
    const created = await s.analytics.createDashboard(parse(schemas.dashboard, req.body) as DashboardInput, p.userId);
    reply.code(201);
    return created;
  });

  app.patch('/api/dashboards/:id', async (req) => {
    analyst(req);
    return s.analytics.updateDashboard(params(req).id!, parsePatch(schemas.dashboard, req.body) as Partial<DashboardInput>);
  });

  app.delete('/api/dashboards/:id', async (req) => {
    analyst(req);
    await s.analytics.deleteDashboard(params(req).id!);
    return { ok: true };
  });

  // ---------- module pages ----------

  app.get('/api/forecast', async (req) => {
    const q = query(req);
    return s.sales.forecast(principalOf(req), { groupBy: q.groupBy === 'owner' ? 'owner' : 'month', months: intParam(q.months, 6, 1, 24) });
  });

  app.get('/api/org-chart', async (req) => s.hr.orgChart(principalOf(req)));

  app.get('/api/finance', async (req) => s.finance.summary(principalOf(req)));

  const postingChanges = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };
  app.get('/api/finance/posting', postingChanges, async (req) => s.posting.status(principalOf(req)));
  app.put('/api/finance/posting', postingChanges, async (req) => s.posting.configure(principalOf(req), parse(schemas.postingSettings, req.body)));
  app.post('/api/finance/posting/retry', postingChanges, async (req) => s.posting.retry(principalOf(req)));
}
