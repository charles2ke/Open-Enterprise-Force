import type { FastifyInstance } from 'fastify';
import type { Services } from '../services.ts';
import { HTML_LIMIT, params, parse, principalOf, query } from './http.ts';
import * as schemas from './schemas.ts';

/** Shared inboxes: set up in Setup, worked in by their members. */
export function inboxRoutes(app: FastifyInstance, s: Services): void {
  const reads = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
  const changes = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  // ---------- Setup ----------

  app.get('/api/setup/inboxes', reads, async (req) => s.integrations.inboxes.list(principalOf(req)));

  app.post('/api/setup/inboxes', changes, async (req, reply) => {
    const inbox = await s.integrations.inboxes.create(principalOf(req), parse(schemas.createSharedInbox, req.body));
    // Reads the mailbox's recent mail again with the inbox's rules, after any sync that started before.
    s.integrations.enqueueSync(inbox.accountId, true);
    reply.code(201);
    return inbox;
  });

  app.put('/api/setup/inboxes/:id', changes, async (req) => s.integrations.inboxes.update(principalOf(req), params(req).id!, parse(schemas.sharedInbox, req.body)));

  app.delete('/api/setup/inboxes/:id', changes, async (req) => {
    await s.integrations.inboxes.remove(principalOf(req), params(req).id!);
    return { ok: true };
  });

  // ---------- conversations ----------

  app.get('/api/inbox/conversations', reads, async (req) => s.integrations.inboxes.listConversations(principalOf(req), parse(schemas.conversationQuery, query(req))));

  app.get('/api/inbox/conversations/:id', reads, async (req) => s.integrations.inboxes.getConversation(principalOf(req), params(req).id!));

  app.patch('/api/inbox/conversations/:id', changes, async (req) =>
    s.integrations.inboxes.updateConversation(principalOf(req), params(req).id!, parse(schemas.conversationUpdate, req.body)),
  );

  app.post('/api/inbox/conversations/:id/reply', { ...changes, bodyLimit: HTML_LIMIT }, async (req, reply) => {
    const result = await s.integrations.inboxes.reply(principalOf(req), params(req).id!, parse(schemas.inboxReply, req.body));
    reply.code(201);
    return result;
  });
}
