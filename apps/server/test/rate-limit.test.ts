import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp, timeWindowMs } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Services } from '../src/services.ts';
import { createTestServices } from './helpers.ts';

let s: Services;
let app: FastifyInstance;
let admin: string;
let maria: string;
let ipCount = 0;
/** Each test signs in from its own client IP, so sign-ins do not use up the anonymous limit of another test. */
const freshIp = () => `198.51.100.${++ipCount}`;

async function login(target: FastifyInstance, key: string): Promise<string> {
  const res = await target.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: freshIp(), payload: { email: `${key}@titoforce.example`, password: 'titoforce' } });
  expect(res.statusCode).toBe(200);
  return `tf_session=${res.cookies.find((c) => c.name === 'tf_session')!.value}`;
}

beforeAll(async () => {
  s = await createTestServices({ env: { TITO_RATE_LIMIT: '5', TITO_RATE_LIMIT_ANONYMOUS: '3' } });
  app = await buildApp(s);
  [admin, maria] = [await login(app, 'admin'), await login(app, 'maria')];
});
afterAll(async () => {
  await app?.close();
  await s?.close();
});
afterEach(() => vi.restoreAllMocks());

describe('API rate limits', () => {
  it('limits each signed-in user, reports the limit in headers and allows requests again after a minute', async () => {
    const fresh = await buildApp(s);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const me = (cookie: string) => fresh.inject({ url: '/api/auth/session', headers: { cookie } });
    for (let i = 0; i < 5; i++) {
      const res = await me(admin);
      expect(res.statusCode).toBe(200);
      expect([res.headers['ratelimit-limit'], res.headers['ratelimit-remaining'], res.headers['ratelimit-reset']]).toEqual(['5', String(4 - i), '60']);
    }
    vi.mocked(Date.now).mockReturnValue(now + 15_000);
    const limited = await me(admin);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect([limited.headers['ratelimit-remaining'], limited.headers['retry-after']]).toEqual(['0', '45']);
    // Each user has their own limit, even from the same address.
    expect((await me(maria)).statusCode).toBe(200);
    vi.mocked(Date.now).mockReturnValue(now + 60_000);
    expect((await me(admin)).statusCode).toBe(200);
    await fresh.close();
  });

  it('limits requests without a session by client IP, failed ones included, but never health checks', async () => {
    const fresh = await buildApp(s);
    const ip = freshIp();
    const anonymous = (headers: Record<string, string> = {}, remoteAddress = ip) => fresh.inject({ url: '/api/auth/session', headers, remoteAddress });
    expect((await anonymous()).statusCode).toBe(401);
    expect((await anonymous({ authorization: ['Bearer', 'tf_not_a_token'].join(' ') })).statusCode).toBe(401);
    expect((await anonymous({ 'x-tito-org': 'nowhere' })).statusCode).toBe(404);
    const limited = await anonymous();
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect((await anonymous({}, freshIp())).statusCode).toBe(401);
    for (let i = 0; i < 5; i++) expect((await fresh.inject({ url: '/api/health', remoteAddress: ip })).statusCode).toBe(200);
    // Signed-in requests from that address count against the user's limit instead.
    expect((await fresh.inject({ url: '/api/auth/session', headers: { cookie: admin }, remoteAddress: ip })).statusCode).toBe(200);
    await fresh.close();
  });
});

describe('route rate limits', () => {
  let roomy: Services;
  let roomyApp: FastifyInstance;
  beforeAll(async () => {
    roomy = await createTestServices({ env: { TITO_RATE_LIMIT: '1000' } });
    roomyApp = await buildApp(roomy);
  });
  afterAll(async () => {
    await roomyApp?.close();
    await roomy?.close();
  });

  it('applies a route\'s own limit on top of the API-wide one', async () => {
    const cookie = await login(roomyApp, 'maria');
    const mfa = () => roomyApp.inject({ url: '/api/auth/mfa', headers: { cookie } });
    const first = await mfa();
    expect([first.statusCode, first.headers['ratelimit-limit'], first.headers['ratelimit-remaining']]).toEqual([200, '60', '59']);
    for (let i = 1; i < 60; i++) expect((await mfa()).statusCode).toBe(200);
    expect((await mfa()).statusCode).toBe(429);
    const other = await roomyApp.inject({ url: '/api/auth/session', headers: { cookie } });
    // Only the 60 allowed requests used up the API-wide limit.
    expect([other.statusCode, other.headers['ratelimit-limit'], other.headers['ratelimit-remaining']]).toEqual([200, '1000', String(1000 - 60 - 1)]);
  });

  it('turns the API-wide limits off with 0', async () => {
    const open = await createTestServices({ env: { TITO_RATE_LIMIT: '0', TITO_RATE_LIMIT_ANONYMOUS: '0' } });
    const openApp = await buildApp(open);
    try {
      const res = await openApp.inject({ url: '/api/auth/session' });
      expect(res.statusCode).toBe(401);
      expect(res.headers['ratelimit-limit']).toBeUndefined();
    } finally {
      await openApp.close();
      await open.close();
    }
  });
});

describe('rate limit settings', () => {
  it('reads requests per minute from the environment, falling back to the defaults', () => {
    expect(loadConfig({}).rateLimit).toEqual({ user: 600, anonymous: 120 });
    expect(loadConfig({ TITO_RATE_LIMIT: '90', TITO_RATE_LIMIT_ANONYMOUS: '0' }).rateLimit).toEqual({ user: 90, anonymous: 0 });
    expect(loadConfig({ TITO_RATE_LIMIT: 'lots', TITO_RATE_LIMIT_ANONYMOUS: '-1' }).rateLimit).toEqual({ user: 600, anonymous: 120 });
  });

  it('parses route windows', () => {
    expect([timeWindowMs(500), timeWindowMs('1 minute'), timeWindowMs('30 seconds'), timeWindowMs('2h'), timeWindowMs('250ms')]).toEqual([500, 60_000, 30_000, 7_200_000, 250]);
    expect(() => timeWindowMs('soon')).toThrow('Invalid rate limit window');
  });
});
