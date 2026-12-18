import type { FastifyInstance } from 'fastify';
import type { Services } from '../services.ts';
import { AppError, RateLimiter } from '../util.ts';
import { auth, parse } from './http.ts';
import * as schemas from './schemas.ts';

export function graphqlRoutes(app: FastifyInstance, s: Services): void {
  // Each request can run many queries, so bound them per user.
  const requests = new RateLimiter(120, 60_000);

  /** Read-only GraphQL API over the objects and joined tables the caller can read (see platform/graphql.ts). */
  app.post('/api/graphql', async (req, reply) => {
    const a = auth(req);
    const body = parse(schemas.graphqlRequest, req.body);
    if (!requests.hit(a.user.id)) throw new AppError(429, 'rate_limited', 'Too many GraphQL requests. Please wait a minute.');
    const res = await s.graphql.execute(a.principal, body);
    reply.code(res.status);
    return res.body;
  });
}
