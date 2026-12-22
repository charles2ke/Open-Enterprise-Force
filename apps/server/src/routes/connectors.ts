import type { FastifyInstance, FastifyRequest } from 'fastify';
import { toOpenWorkflows } from '../integrations/apps.ts';
import { assertManageAutomations, assertSetup, type Principal } from '../platform/principal.ts';
import type { Services } from '../services.ts';
import { forbidden, notFound } from '../util.ts';
import { attachmentDisposition } from './integrations.ts';
import { auth, params, parse, principalOf } from './http.ts';
import * as schemas from './schemas.ts';

const admin = (req: FastifyRequest): Principal => {
  const p = principalOf(req);
  assertSetup(p);
  return p;
};

const userIdOf = (req: FastifyRequest): string => {
  const a = auth(req);
  if (a.principal.type !== 'user') throw forbidden('Only users can manage integrations');
  return a.user.id;
};

const reads = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
const changes = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };
/** Calls another service (Slack, Teams, TitoDocs, Amazon, Google, Microsoft). */
const outbound = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

/**
 * Connectors (Slack, Microsoft Teams, TitoDocs) and the other app integrations: Send to Kindle, Apple Contacts cards,
 * Google Drive and OneDrive, Jarvis knowledge links and Open-Workflows exports.
 */
export function connectorRoutes(app: FastifyInstance, s: Services): void {
  const connectors = () => s.integrations.connectors;
  const apps = () => s.integrations.apps;

  // ---------- administration ----------

  app.get('/api/connectors', reads, async (req) => {
    admin(req);
    return connectors().list();
  });

  app.post('/api/connectors', changes, async (req, reply) => {
    const p = admin(req);
    const created = await connectors().create(p, parse(schemas.createConnector, req.body));
    reply.code(201);
    return created;
  });

  app.patch('/api/connectors/:id', changes, async (req) => {
    admin(req);
    return connectors().update(params(req).id!, parse(schemas.updateConnector, req.body));
  });

  app.delete('/api/connectors/:id', changes, async (req) => {
    admin(req);
    await connectors().remove(params(req).id!);
    return { ok: true };
  });

  app.post('/api/connectors/:id/test', outbound, async (req) => {
    admin(req);
    return connectors().test(params(req).id!);
  });

  /** Enabled connectors (names only): what users share to and automations post to. */
  app.get('/api/connectors/available', reads, async (req) => {
    principalOf(req);
    return connectors().refs();
  });

  // ---------- records ----------

  app.post('/api/records/:object/:id/share', outbound, async (req) => {
    const { object, id } = params(req);
    return connectors().shareRecord(principalOf(req), object!, id!, parse(schemas.shareRecord, req.body));
  });

  app.post('/api/records/:object/:id/documents', outbound, async (req, reply) => {
    const { object, id } = params(req);
    const result = await connectors().createDocument(principalOf(req), object!, id!, parse(schemas.createDocument, req.body).connectorId);
    reply.code(201);
    return result;
  });

  app.post('/api/records/:object/:id/kindle', outbound, async (req) => {
    const { object, id } = params(req);
    return apps().sendToKindle(principalOf(req), object!, id!, parse(schemas.sendToKindle, req.body).to);
  });

  app.get('/api/records/:object/:id/vcard', reads, async (req, reply) => {
    const { object, id } = params(req);
    const card = await apps().vcard(principalOf(req), object!, id!);
    return reply.header('content-type', 'text/vcard; charset=utf-8').header('content-disposition', attachmentDisposition(card.fileName)).send(card.body);
  });

  app.post('/api/attachments/:id/save-to-cloud', outbound, async (req) => {
    return apps().saveToCloud(principalOf(req), params(req).id!, parse(schemas.saveToCloud, req.body).accountId);
  });

  // ---------- Jarvis ----------

  app.post('/api/integrations/jarvis-feed', changes, async (req) => apps().createJarvisFeed(userIdOf(req)));

  app.delete('/api/integrations/jarvis-feed', changes, async (req) => {
    await apps().deleteJarvisFeed(userIdOf(req));
    return { ok: true };
  });

  // Jarvis fetches this link when it is added as a knowledge source; the token in it is the only credential.
  app.get('/api/jarvis/feed/:file', { config: { public: true, rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const file = params(req).file ?? '';
    const body = await apps().jarvisFeed(file.replace(/\.txt$/i, ''));
    if (body === undefined) throw notFound('Briefing not found');
    return reply.header('content-type', 'text/plain; charset=utf-8').header('cache-control', 'no-store').header('x-robots-tag', 'noindex').send(body);
  });

  // ---------- Open-Workflows ----------

  app.get('/api/automations/:id/open-workflows', reads, async (req) => {
    assertManageAutomations(principalOf(req));
    const automation = await s.automations.get(params(req).id!);
    const agents = new Map((await s.agents.list()).map((a) => [a.id, a.name]));
    const named = new Map((await connectors().list()).map((c) => [c.id, c.name]));
    const label = s.metadata.get(automation.object)?.label ?? automation.object;
    return toOpenWorkflows(automation, label, { agent: (id) => agents.get(id), connector: (id) => named.get(id) });
  });
}
