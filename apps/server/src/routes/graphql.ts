import type { FastifyInstance } from 'fastify';
import type { Services } from '../services.ts';
import { auth, parse } from './http.ts';
import * as schemas from './schemas.ts';

export function graphqlRoutes(app: FastifyInstance, s: Services): void {
  /**
   * Read-only GraphQL API over the objects and joined tables the caller can read (see platform/graphql.ts). Each request
   * can run many queries, so each user gets a limit of their own on top of the API-wide one.
   */
  app.post('/api/graphql', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const a = auth(req);
    const body = parse(schemas.graphqlRequest, req.body);
    const res = await s.graphql.execute(a.principal, body);
    reply.code(res.status);
    return res.body;
  });
}
