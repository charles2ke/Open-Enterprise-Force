import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { seedIfNeeded } from '../src/seed/index.ts';
import { sandboxTables } from '../src/tenancy/copy.ts';
import { DEFAULT_TENANT_ID, tenantsDirectory } from '../src/tenancy/locator.ts';
import { Platform } from '../src/tenancy/platform.ts';
import { organizationConfig } from '../src/tenancy/urls.ts';
import { createTestPlatform, createTestServices } from './helpers.ts';

const JSON_HEADERS = { 'content-type': 'application/json' };

let platform: Platform;
let app: FastifyInstance;
/** Session cookie of the default organization's administrator. */
let admin: string;

function cookieOf(res: LightMyRequestResponse): string {
  const c = res.cookies.find((x) => x.name.startsWith('tf_session'));
  if (!c) throw new Error(`No session cookie (status ${res.statusCode}: ${res.body})`);
  return `${c.name}=${c.value}`;
}

async function signIn(email: string, org?: string, password = 'titoforce'): Promise<{ cookie: string; token: string; res: LightMyRequestResponse }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: org ? { 'x-tito-org': org } : {},
    payload: { email, password, issueToken: true },
  });
  expect(res.statusCode, res.body).toBe(200);
  return { cookie: cookieOf(res), token: res.json().token, res };
}

const get = (url: string, headers: Record<string, string> = {}) => app.inject({ url, headers });
const send = (method: 'POST' | 'PATCH' | 'DELETE', url: string, headers: Record<string, string>, payload: unknown = {}) =>
  app.inject({ method, url, headers: { ...JSON_HEADERS, ...headers }, payload: JSON.stringify(payload) });

async function count(object: string, headers: Record<string, string>): Promise<number> {
  const res = await send('POST', `/api/records/${object}/query`, headers, { pageSize: 1 });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().total;
}

beforeAll(async () => {
  platform = await createTestPlatform({ env: { TITO_ALLOW_SIGNUP: 'true', TITO_BASE_DOMAIN: 'crm.test', TITO_CORS_ORIGINS: 'capacitor://localhost, https://localhost' } });
  app = await buildApp(platform);
  admin = (await signIn('admin@titoforce.example')).cookie;
});
afterAll(async () => {
  await app?.close();
  await platform?.close();
});

describe('organizations', () => {
  let acme: { cookie: string; token: string; id: string };

  beforeAll(async () => {
    const res = await send('POST', '/api/signup', {}, {
      organization: 'Acme',
      organizationName: 'Acme Inc',
      name: 'Ada Lovelace',
      email: 'ada@acme.test',
      password: 'correct-horse-battery',
      issueToken: true,
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    expect(body.organization).toMatchObject({ slug: 'acme', name: 'Acme Inc', kind: 'production', status: 'active' });
    expect(body.user).toMatchObject({ email: 'ada@acme.test', name: 'Ada Lovelace', roleId: 'admin' });
    acme = { cookie: cookieOf(res), token: body.token, id: body.organization.id };
    expect(acme.cookie.startsWith(`tf_session_${acme.id}=`)).toBe(true);
  });

  it('gives a new organization its own empty database with the person signing up as administrator', async () => {
    const session = await get('/api/auth/session', { cookie: acme.cookie, 'x-tito-org': 'acme' });
    expect(session.statusCode).toBe(200);
    expect(session.json().organization.slug).toBe('acme');
    expect(await count('account', { cookie: acme.cookie, 'x-tito-org': 'acme' })).toBe(0);
    expect(await count('account', { cookie: admin })).toBeGreaterThan(0);
    const users = (await get('/api/users', { cookie: acme.cookie, 'x-tito-org': 'acme' })).json() as { email: string }[];
    expect(users.map((u) => u.email)).toContain('ada@acme.test');
    expect(users.map((u) => u.email)).not.toContain('maria@titoforce.example');
    const config = (await get('/api/config?org=acme')).json();
    expect(config).toMatchObject({ demo: false, demoLogins: [], organization: { slug: 'acme', name: 'Acme Inc' }, multiOrg: true, signup: true });
  });

  it('keeps each organization’s records apart', async () => {
    const created = await send('POST', '/api/records/account', { cookie: acme.cookie, 'x-tito-org': 'acme' }, { fields: { name: 'Acme Only Ltd' } });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().record.id as string;
    const own = await get(`/api/records/account/${id}`, { cookie: acme.cookie, 'x-tito-org': 'acme' });
    expect(own.statusCode, own.body).toBe(200);
    expect((await get(`/api/records/account/${id}`, { cookie: admin })).statusCode).toBe(404);
    const search = await send('POST', '/api/records/account/query', { cookie: admin }, { q: 'Acme Only' });
    expect(search.json().total).toBe(0);
  });

  it('routes requests by header, query parameter, subdomain or session token', async () => {
    const bearer = { authorization: `Bearer ${acme.token}` };
    expect((await get('/api/auth/session', bearer)).json().organization.slug).toBe('acme');
    expect((await get('/api/auth/session?org=acme', { cookie: acme.cookie })).json().organization.slug).toBe('acme');
    expect((await get('/api/auth/session', { cookie: acme.cookie, host: 'acme.crm.test' })).json().organization.slug).toBe('acme');
    expect((await get('/api/config', { host: 'www.crm.test' })).json().organization.slug).toBe('default');

    const mismatch = await get('/api/auth/session', { ...bearer, host: 'acme.crm.test', 'x-tito-org': 'default' });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json().error.code).toBe('organization_mismatch');
    const unknown = await get('/api/config', { 'x-tito-org': 'nope' });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.code).toBe('organization_not_found');
  });

  it('addresses an organization by an /org/<ID> path, for the API and for pages', async () => {
    const session = await get('/org/acme/api/auth/session', { cookie: acme.cookie });
    expect(session.statusCode, session.body).toBe(200);
    expect(session.json().organization.slug).toBe('acme');
    const mismatch = await get('/org/acme/api/auth/session', { cookie: acme.cookie, 'x-tito-org': 'default' });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json().error.code).toBe('organization_mismatch');
    expect((await get('/org/nope/api/config')).json().error.code).toBe('organization_not_found');

    // Pages open in the web app, which remembers the organization from `?org=`. Only addresses on this site are kept.
    const page = await get('/org/acme/app/sales?view=mine');
    expect(page.statusCode).toBe(302);
    expect(page.headers.location).toBe('/app/sales?view=mine&org=acme');
    expect((await get('/org/acme')).headers.location).toBe('/?org=acme');
    expect((await get('/org/acme//evil.example/x')).headers.location).toBe('/?org=acme');
  });

  it('passes Google and Microsoft sign-ins on to the organization that started them', async () => {
    // Providers send every organization's sign-ins back to the server's own address; the state names the organization.
    const callback = `/api/integrations/oauth/google/callback?code=abc&state=${acme.id}.xyz`;
    const res = await get(callback);
    expect(res.statusCode).toBe(302);
    const to = new URL(String(res.headers.location));
    expect(to.hostname).toBe('acme.crm.test');
    expect(`${to.pathname}${to.search}`).toBe(callback);
    // There, without a session in that organization, the sign-in ends on its settings page with an error.
    const there = await get(callback, { host: 'acme.crm.test' });
    expect(there.statusCode).toBe(302);
    expect(String(there.headers.location)).toMatch(/^\/settings\?integrationError=/);
  });

  it('signs in with an organization’s own single sign-on provider, at that organization’s addresses', async () => {
    const ISSUER = 'https://idp.acme.test';
    const key = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const grants = new Map<string, { idToken: string; redirectUri: string }>();
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const services = await platform.servicesFor((await platform.tenantBySlug('acme'))!);
    services.sso.oidc.fetchImpl = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/.well-known/openid-configuration') {
        return json({ issuer: ISSUER, authorization_endpoint: `${ISSUER}/authorize`, token_endpoint: `${ISSUER}/token`, jwks_uri: `${ISSUER}/jwks` });
      }
      if (url.pathname === '/jwks') return json({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
      if (url.pathname === '/token') {
        const form = new URLSearchParams(String(init?.body));
        const grant = grants.get(form.get('code') ?? '');
        if (!grant || form.get('redirect_uri') !== grant.redirectUri) return json({ error: 'invalid_grant' }, 400);
        return json({ id_token: grant.idToken, access_token: 'access-token', token_type: 'Bearer' });
      }
      return json({ error: 'not_found' }, 404);
    };

    const created = await send('POST', '/api/sso-providers', { cookie: acme.cookie, 'x-tito-org': 'acme' }, {
      id: 'okta', type: 'oidc', name: 'Okta', oidc: { issuer: ISSUER, clientId: 'titoforce' }, clientSecret: 's3cret',
    });
    expect(created.statusCode, created.body).toBe(201);
    const redirectUri = created.json().urls.redirect as string;
    expect(redirectUri).toMatch(/^http:\/\/localhost(:80)?\/org\/acme\/api\/auth\/sso\/okta\/callback$/);
    // On the organization's own subdomain, its addresses need no prefix.
    const bySubdomain = (await get('/api/sso-providers', { cookie: acme.cookie, host: 'acme.crm.test' })).json();
    expect(bySubdomain.providers[0].urls.redirect).toBe('http://acme.crm.test/api/auth/sso/okta/callback');
    expect((await get('/api/config?org=acme')).json().sso).toEqual([{ id: 'okta', name: 'Okta', type: 'oidc' }]);
    expect((await get('/api/config')).json().sso).not.toContainEqual(expect.objectContaining({ id: 'okta' }));

    const start = await get('/org/acme/api/auth/sso/okta/start?next=%2Fapp%2Fsales');
    expect(start.statusCode, start.body).toBe(302);
    const authorize = new URL(String(start.headers.location));
    expect(authorize.searchParams.get('redirect_uri')).toBe(redirectUri);
    const flow = start.cookies.find((c) => c.name === `tf_sso_${acme.id}`)!;
    expect(flow.path).toBe('/');

    const code = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const claims = { iss: ISSUER, aud: 'titoforce', sub: 'ada-1', email: 'ada@acme.test', email_verified: true, iat: now, exp: now + 300, nonce: authorize.searchParams.get('nonce') };
    const data = `${enc({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${enc(claims)}`;
    grants.set(code, { idToken: `${data}.${sign('sha256', Buffer.from(data), key.privateKey).toString('base64url')}`, redirectUri });
    const done = await get(`/org/acme/api/auth/sso/okta/callback?code=${code}&state=${encodeURIComponent(authorize.searchParams.get('state')!)}`, {
      cookie: `${flow.name}=${flow.value}`,
    });
    expect(done.statusCode, done.body).toBe(303);
    expect(done.headers.location).toBe('/app/sales?org=acme');
    const session = await get('/api/auth/session', { cookie: cookieOf(done), 'x-tito-org': 'acme' });
    expect(session.json()).toMatchObject({ user: { email: 'ada@acme.test' }, organization: { slug: 'acme' } });
  });

  it('lets the mobile app call the API from its own origin with a token, never with cookies', async () => {
    const origin = 'capacitor://localhost';
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/records/account/query',
      headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type, x-tito-org' },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(origin);
    expect(preflight.headers['access-control-allow-headers']).toBe('authorization, content-type, x-tito-locale, x-tito-org');
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();

    const res = await send('POST', '/api/records/account/query', { origin, authorization: `Bearer ${acme.token}` }, { pageSize: 1 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
    // Errors are readable by the app too.
    const signedOut = await get('/api/auth/session', { origin: 'https://localhost' });
    expect(signedOut.statusCode).toBe(401);
    expect(signedOut.headers['access-control-allow-origin']).toBe('https://localhost');

    // Other sites get no CORS headers, so browsers stop them at the preflight.
    const evil = await app.inject({ method: 'OPTIONS', url: '/api/records/account/query', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
    expect(evil.statusCode).not.toBe(204);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('never accepts one organization’s session in another', async () => {
    // Acme's cookie is named after Acme, so the default organization does not even see it…
    expect((await get('/api/auth/session', { cookie: acme.cookie })).statusCode).toBe(401);
    // …and a token presented to the wrong organization is rejected.
    expect((await get('/api/auth/session', { authorization: `Bearer ${acme.token}`, 'x-tito-org': 'default' })).statusCode).toBe(401);
    const forged = admin.replace(/^tf_session=/, `tf_session_${acme.id}=`);
    expect((await get('/api/auth/session', { cookie: forged, 'x-tito-org': 'acme' })).statusCode).toBe(401);
    // Same email and password in another organization: no account there.
    const wrongOrg = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'ada@acme.test', password: 'correct-horse-battery' } });
    expect(wrongOrg.statusCode).toBe(401);
    const typed = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'ada@acme.test', password: 'correct-horse-battery', organization: 'ACME' } });
    expect(typed.statusCode, typed.body).toBe(200);
    expect(typed.json().organization.slug).toBe('acme');
  });

  it('validates organization IDs and rejects taken ones', async () => {
    const attempt = (organization: string) =>
      send('POST', '/api/signup', {}, { organization, organizationName: 'X', name: 'X', email: 'x@x.test', password: 'long-enough-1' });
    for (const bad of ['default', 'www', 'a--b', '-acme', 'acme_inc', 'x'.repeat(40)]) expect((await attempt(bad)).statusCode, bad).toBe(400);
    const taken = await attempt('acme');
    expect(taken.statusCode).toBe(409);
    expect(await platform.listTenants()).toHaveLength(2);
  });

  it('blocks suspended organizations until they are resumed', async () => {
    const tenant = (await platform.tenantBySlug('acme'))!;
    await platform.setSuspended(tenant, true);
    const res = await get('/api/auth/session', { cookie: acme.cookie, 'x-tito-org': 'acme' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('organization_suspended');
    await platform.setSuspended((await platform.tenantBySlug('acme'))!, false);
    expect((await get('/api/auth/session', { cookie: acme.cookie, 'x-tito-org': 'acme' })).statusCode).toBe(200);
  });

  it('does not offer sign-up or sandboxes when serving a single organization', async () => {
    const s = await createTestServices();
    const single = await buildApp(s);
    try {
      expect((await single.inject({ method: 'POST', url: '/api/signup', payload: {} })).statusCode).toBe(404);
      const config = (await single.inject('/api/config')).json();
      expect(config).toMatchObject({ multiOrg: false, signup: false, organization: { slug: 'default' } });
    } finally {
      await single.close();
      await s.close();
    }
  });
});

describe('sandboxes', () => {
  // Production has a sharing rule, a single sign-on provider and identity, and a user with two-factor authentication,
  // which sandboxes copy, and a connected calendar and a calendar link, which they must not copy.
  beforeAll(async () => {
    const production = await platform.servicesFor(platform.defaultTenant());
    await production.sharing.create({
      object: 'account', name: 'Managers share accounts', description: '', type: 'owner', ownerRoles: ['sales_manager'],
      criteria: null, shareWith: ['sales_rep'], access: 'read', active: true,
    });
    const sso = await send('POST', '/api/sso-providers', { cookie: admin }, { id: 'corp', type: 'oidc', name: 'Corp', oidc: { issuer: 'https://idp.test', clientId: 'tf' } });
    expect(sso.statusCode, sso.body).toBe(201);
    const noah = (await production.users.listUsers(false)).find((u) => u.email === 'noah@titoforce.example')!;
    const now = new Date().toISOString();
    await production.db.run('INSERT INTO user_mfa (user_id, secret, enabled, created_at, enabled_at) VALUES (?, ?, 1, ?, ?)', [noah.id, 'JBSWY3DPEHPK3PXP', now, now]);
    await production.db.run('INSERT INTO user_identities (provider_id, subject, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)', ['corp', 'noah-1', noah.id, noah.email, now]);
    await production.db.run(
      `INSERT INTO connected_accounts (id, user_id, provider, label, settings, sync_state, status, created_at, updated_at)
       VALUES ('acc_noah', ?, 'ics', 'Holidays', '{}', '{}', 'active', ?, ?)`,
      [noah.id, now, now],
    );
    await production.db.run('INSERT INTO calendar_feeds (user_id, token_hash, created_at) VALUES (?, ?, ?)', [noah.id, 'feed-hash', now]);
  });

  async function createSandbox(name: string, type: 'developer' | 'full') {
    const res = await send('POST', '/api/sandboxes', { cookie: admin }, { name, type });
    expect(res.statusCode, res.body).toBe(202);
    expect(res.json()).toMatchObject({ slug: `default--${name}`, kind: 'sandbox', sandboxType: type, status: 'provisioning', createdByName: 'Alex Morgan' });
    await platform.idle();
    const ready = await get(`/api/sandboxes/${res.json().id}`, { cookie: admin });
    expect(ready.json().status).toBe('active');
    return ready.json() as { id: string; slug: string };
  }

  it('copies configuration and users, but no records, into a developer sandbox', async () => {
    const sb = await createSandbox('dev', 'developer');
    const maria = await signIn('maria@titoforce.example', sb.slug);
    expect(maria.res.json().organization).toMatchObject({ kind: 'sandbox', parentSlug: 'default', parentName: 'Default organization' });
    expect(await count('account', { cookie: maria.cookie, 'x-tito-org': sb.slug })).toBe(0);
    const sbAdmin = await signIn('admin@titoforce.example', sb.slug);
    const objects = (await get('/api/objects', { cookie: sbAdmin.cookie, 'x-tito-org': sb.slug })).json() as { apiName: string }[];
    const production = (await get('/api/objects', { cookie: admin })).json() as { apiName: string }[];
    expect(objects.map((o) => o.apiName).sort()).toEqual(production.map((o) => o.apiName).sort());

    // Sharing rules, single sign-on and second factors come along; connected calendars and calendar links do not.
    const prodDb = (await platform.servicesFor(platform.defaultTenant())).db;
    const sandboxDb = (await platform.servicesFor((await platform.tenantById(sb.id))!)).db;
    const n = async (db: typeof prodDb, table: string) => Number((await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n);
    for (const table of ['sharing_rules', 'sso_providers', 'user_identities', 'user_mfa']) {
      expect(await n(prodDb, table), table).toBeGreaterThan(0);
      expect(await n(sandboxDb, table), table).toBe(await n(prodDb, table));
    }
    for (const table of ['connected_accounts', 'calendar_feeds']) expect(await n(sandboxDb, table), table).toBe(0);
    const noah = await send('POST', '/api/auth/login', { 'x-tito-org': sb.slug }, { email: 'noah@titoforce.example', password: 'titoforce' });
    expect(noah.json()).toMatchObject({ mfaRequired: true });

    // Changes made in the sandbox stay there.
    const created = await send('POST', '/api/objects', { cookie: sbAdmin.cookie, 'x-tito-org': sb.slug }, { label: 'Vehicle', pluralLabel: 'Vehicles' });
    expect(created.statusCode, created.body).toBe(201);
    expect((await get('/api/objects/vehicle', { cookie: admin })).statusCode).toBe(404);
  });

  it('copies every record into a full sandbox, table by table', async () => {
    const sb = await createSandbox('full', 'full');
    const production = await platform.servicesFor(platform.defaultTenant());
    const sandbox = await platform.servicesFor((await platform.tenantById(sb.id))!);
    for (const table of sandboxTables('full')) {
      const n = async (db: typeof production.db) => Number((await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n);
      expect(await n(sandbox.db), table).toBe(await n(production.db));
    }
    expect((await sandbox.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sessions'))!.n).toBe(0);
    const maria = await signIn('maria@titoforce.example', sb.slug);
    expect(await count('opportunity', { cookie: maria.cookie, 'x-tito-org': sb.slug })).toBe(await count('opportunity', { cookie: admin }));
  });

  it('refreshes a sandbox from production and signs everyone out', async () => {
    const sb = (await platform.tenantBySlug('default--dev'))!;
    const user = await signIn('admin@titoforce.example', sb.slug);
    const headers = { cookie: user.cookie, 'x-tito-org': sb.slug };
    expect((await send('POST', '/api/records/account', headers, { fields: { name: 'Sandbox Only' } })).statusCode).toBe(201);
    expect(await count('account', headers)).toBe(1);

    const res = await send('POST', `/api/sandboxes/${sb.id}/refresh`, { cookie: admin });
    expect(res.statusCode, res.body).toBe(202);
    expect(res.json().status).toBe('refreshing');
    const during = await get('/api/config', { 'x-tito-org': sb.slug });
    expect([200, 503]).toContain(during.statusCode);
    await platform.idle();
    const after = (await platform.tenantById(sb.id))!;
    expect(after).toMatchObject({ status: 'active', generation: sb.generation + 1, error: null });
    expect(after.refreshedAt).not.toBeNull();

    expect((await get('/api/auth/session', headers)).statusCode).toBe(401);
    const again = await signIn('admin@titoforce.example', sb.slug);
    expect(await count('account', { cookie: again.cookie, 'x-tito-org': sb.slug })).toBe(0);
    expect((await get('/api/objects/vehicle', { cookie: again.cookie, 'x-tito-org': sb.slug })).statusCode).toBe(404);
  });

  it('lets only administrators of the production organization manage sandboxes', async () => {
    const maria = await signIn('maria@titoforce.example');
    expect((await get('/api/sandboxes', { cookie: maria.cookie })).statusCode).toBe(403);
    expect((await send('POST', '/api/sandboxes', { cookie: maria.cookie }, { name: 'mine', type: 'developer' })).statusCode).toBe(403);

    const inSandbox = await signIn('admin@titoforce.example', 'default--dev');
    const headers = { cookie: inSandbox.cookie, 'x-tito-org': 'default--dev' };
    expect((await get('/api/sandboxes', headers)).json()).toMatchObject({ enabled: false, sandboxes: [] });
    expect((await send('POST', '/api/sandboxes', headers, { name: 'nested', type: 'developer' })).statusCode).toBe(400);

    const list = (await get('/api/sandboxes', { cookie: admin })).json();
    expect(list.enabled).toBe(true);
    expect(list.sandboxes.map((s: { slug: string }) => s.slug).sort()).toEqual(['default--dev', 'default--full']);
  });

  it('validates sandbox names', async () => {
    for (const name of ['Bad Name', 'a--b', '-x', 'x'.repeat(21)]) {
      expect((await send('POST', '/api/sandboxes', { cookie: admin }, { name, type: 'developer' })).statusCode, name).toBe(400);
    }
    expect((await send('POST', '/api/sandboxes', { cookie: admin }, { name: 'DEV', type: 'developer' })).statusCode).toBe(409);
  });

  it('deletes a sandbox together with its database', async () => {
    const sb = (await platform.tenantBySlug('default--full'))!;
    expect((await send('DELETE', `/api/sandboxes/${sb.id}`, { cookie: admin })).statusCode).toBe(200);
    expect(await platform.tenantById(sb.id)).toBeNull();
    expect((await get(`/api/sandboxes/${sb.id}`, { cookie: admin })).statusCode).toBe(404);
    expect((await get('/api/config', { 'x-tito-org': 'default--full' })).statusCode).toBe(404);
  });
});

describe('organization configuration', () => {
  it('gives other organizations their own addresses, but not the operator’s mail relay or phone number', () => {
    const config = loadConfig({
      TITO_PUBLIC_URL: 'https://crm.example.com',
      TITO_SMTP_URL: 'smtp://relay.example.com',
      TITO_EMAIL_FROM: 'crm@example.com',
      TITO_TWILIO_ACCOUNT_SID: 'AC123',
      TITO_TWILIO_AUTH_TOKEN: 'token',
      TITO_TWILIO_NUMBER: '+14155550100',
    });
    const own = organizationConfig(config, { id: DEFAULT_TENANT_ID, slug: 'default' }, 'sqlite::memory:');
    expect(own.integrations).toEqual(config.integrations);
    expect(own.integrations.twilio).not.toBeNull();

    const acme = { id: 'acme1', slug: 'acme' };
    const other = organizationConfig(config, acme, 'sqlite::memory:');
    expect(other.publicUrl).toBe('https://crm.example.com/org/acme');
    // OAuth redirects stay on the server's address, which is registered once with Google and Microsoft.
    expect(other.integrations).toMatchObject({ publicUrl: 'https://crm.example.com/org/acme', serverUrl: 'https://crm.example.com', smtpUrl: null, emailFrom: null, twilio: null });
    expect(organizationConfig({ ...config, baseDomain: 'crm.example.com' }, acme, 'sqlite::memory:').integrations.publicUrl).toBe('https://acme.crm.example.com');
  });
});

describe('organization databases on disk', () => {
  it('stores each organization in its own SQLite file, closes idle ones and reopens them on demand', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tf-orgs-'));
    const config = loadConfig({ TITO_DATABASE_URL: `sqlite:${join(dir, 'tito.db')}`, TITO_SEED_DEMO: 'false', TITO_ADMIN_PASSWORD: 'admin-password-1' });
    const p = await Platform.open(config);
    try {
      await seedIfNeeded(await p.servicesFor(p.defaultTenant()));
      const { tenant, services } = await p.createOrganization({ slug: 'globex', name: 'Globex', admin: { email: 'hank@globex.test', password: 'globex-pass-1', name: 'Hank' } });
      const file = join(tenantsDirectory(config)!, `${tenant.id}-g1.db`);
      expect(file).toBe(join(dir, 'tito-orgs', `${tenant.id}-g1.db`));
      expect(existsSync(file)).toBe(true);
      await services.records.create(await services.users.principalForUser((await services.users.listUsers(false))[0]!.id), 'account', { name: 'Globex Corp' });

      expect(await p.sweep(Date.now())).toBe(0);
      expect(await p.sweep(Date.now() + 11 * 60_000)).toBe(1);
      const reopened = await p.servicesFor(tenant);
      expect(reopened).not.toBe(services);
      expect((await reopened.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE object_api_name = 'account'"))!.n).toBe(1);

      await p.deleteOrganization(tenant);
      expect(existsSync(file)).toBe(false);
      expect(await p.tenantBySlug('globex')).toBeNull();
    } finally {
      await p.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
