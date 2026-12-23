import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Services } from '../src/services.ts';
import { createTestServices, demoUser } from './helpers.ts';

let s: Services;

beforeAll(async () => {
  s = await createTestServices();
});

afterAll(async () => {
  await s?.close();
});

describe('Jarvis briefing field security', () => {
  it('skips sections that need hidden filter fields and falls back when a sort field is hidden', async () => {
    const rep = (await s.users.getRole('sales_rep'))!;
    const fields = rep.permissions.fields ?? {};
    await s.users.upsertRole({
      ...rep,
      permissions: {
        ...rep.permissions,
        fields: {
          ...fields,
          activity: { ...fields.activity, status: 'none' },
          opportunity: { ...fields.opportunity, close_date: 'none' },
          case: { ...fields.case, status: 'none' },
        },
      },
    });

    const query = vi.spyOn(s.records, 'query');
    try {
      const jamesUser = await demoUser(s, 'james');
      const { url } = await s.integrations.apps.createJarvisFeed(jamesUser.id);
      const token = new URL(url).pathname.split('/').pop()!.replace(/\.txt$/, '');
      const feed = await s.integrations.apps.jarvisFeed(token);

      expect(feed).toContain('titoForce briefing for James');
      expect(feed).not.toContain('Open tasks, calls and meetings');
      expect(feed).toContain('Open opportunities');
      expect(feed).not.toContain('Open cases');
      expect(query).toHaveBeenCalledWith(expect.anything(), 'opportunity', expect.objectContaining({ sort: { field: 'created_at', dir: 'asc' } }));
      expect(query.mock.calls.some(([, object]) => object === 'activity' || object === 'case')).toBe(false);
    } finally {
      query.mockRestore();
      await s.users.upsertRole(rep);
    }
  });

  it('skips hidden opportunity stage and uses a visible fallback for hidden activity due date', async () => {
    const rep = (await s.users.getRole('sales_rep'))!;
    const fields = rep.permissions.fields ?? {};
    await s.users.upsertRole({
      ...rep,
      permissions: {
        ...rep.permissions,
        fields: {
          ...fields,
          activity: { ...fields.activity, due_date: 'none' },
          opportunity: { ...fields.opportunity, stage: 'none' },
        },
      },
    });

    const query = vi.spyOn(s.records, 'query');
    try {
      const james = await demoUser(s, 'james');
      const { url } = await s.integrations.apps.createJarvisFeed(james.id);
      const token = new URL(url).pathname.split('/').pop()!.replace(/\.txt$/, '');
      const feed = await s.integrations.apps.jarvisFeed(token);

      expect(feed).toContain('Open tasks, calls and meetings');
      expect(feed).not.toContain('Open opportunities');
      expect(feed).toContain('Open cases');
      expect(query).toHaveBeenCalledWith(expect.anything(), 'activity', expect.objectContaining({ sort: { field: 'created_at', dir: 'asc' } }));
      expect(query.mock.calls.some(([, object]) => object === 'opportunity')).toBe(false);
    } finally {
      query.mockRestore();
      await s.users.upsertRole(rep);
    }
  });
});
