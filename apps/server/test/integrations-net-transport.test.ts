import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const dns = vi.hoisted(() => ({ lookup: vi.fn(), resolve: vi.fn() }));
vi.mock('node:dns', async (original) => ({ ...await original<typeof import('node:dns')>(), lookup: dns.lookup }));
vi.mock('node:dns/promises', async (original) => ({ ...await original<typeof import('node:dns/promises')>(), lookup: dns.resolve }));

import { fetchPublic, resolveHost } from '../src/integrations/net.ts';

let server: http.Server;
let port: number;
let hits: { url?: string; host?: string; method?: string; body: string }[];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      hits.push({ url: req.url, host: req.headers.host, method: req.method, body: Buffer.concat(chunks).toString() });
      if (req.url === '/redirect') {
        res.writeHead(302, { location: '/target' }).end();
      } else if (req.url === '/large') {
        res.end(Buffer.alloc(5 * 1024 * 1024 + 1));
      } else if (req.url === '/hang') {
        // The test aborts this request.
      } else {
        res.setHeader('set-cookie', ['session=abc; HttpOnly; Path=/', 'other=xyz; Path=/']);
        res.setHeader('content-type', 'application/json');
        res.end('{"ok":true}');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
});

beforeEach(() => {
  hits = [];
  dns.lookup.mockReset();
  dns.resolve.mockReset();
  dns.lookup.mockImplementation((_host, _options, callback) => callback(null, [{ address: '127.0.0.1', family: 4 }]));
});

describe('guarded API transport', () => {
  it('rejects a rebound DNS answer at connection time after a public preflight', async () => {
    dns.resolve.mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
    expect(await resolveHost('docs.example', false)).toBe('8.8.8.8');
    await expect(fetchPublic(`http://docs.example:${port}/`, {}, false)).rejects.toThrow('private network');
    expect(dns.lookup).toHaveBeenCalledOnce();
    expect(hits).toHaveLength(0);
  });

  it('blocks literal loopback without a DNS lookup', async () => {
    await expect(fetchPublic(`http://127.0.0.1:${port}/`, {}, false)).rejects.toThrow('private network');
    await expect(fetchPublic(`http://[::1]:${port}/`, {}, false)).rejects.toThrow('private network');
    expect(dns.lookup).not.toHaveBeenCalled();
    expect(hits).toHaveLength(0);
  });

  it('rejects mixed public and private DNS answers', async () => {
    dns.lookup.mockImplementation((_host, _options, callback) => callback(null, [
      { address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 },
    ]));
    await expect(fetchPublic(`http://docs.example:${port}/`, {}, false)).rejects.toThrow('private network');
    expect(hits).toHaveLength(0);
  });

  it('permits private hosts when configured and preserves Host, POST body and separate cookies', async () => {
    const res = await fetchPublic(`http://docs.example:${port}/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"test"}',
    }, true);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.getSetCookie()).toEqual(['session=abc; HttpOnly; Path=/', 'other=xyz; Path=/']);
    expect(hits).toEqual([{ url: '/login', host: `docs.example:${port}`, method: 'POST', body: '{"name":"test"}' }]);
  });

  it('refuses redirects even when follow is requested', async () => {
    await expect(fetchPublic(`http://127.0.0.1:${port}/redirect`, { redirect: 'follow' }, true)).rejects.toThrow('Redirects');
    expect(hits.map((hit) => hit.url)).toEqual(['/redirect']);
  });

  it('rejects oversized responses and respects caller cancellation', async () => {
    await expect(fetchPublic(`http://127.0.0.1:${port}/large`, {}, true)).rejects.toThrow();
    const controller = new AbortController();
    const pending = fetchPublic(`http://127.0.0.1:${port}/hang`, { signal: controller.signal }, true);
    controller.abort();
    await expect(pending).rejects.toThrow();
  });
});
