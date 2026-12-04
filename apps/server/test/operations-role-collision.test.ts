import { describe, expect, it, vi } from 'vitest';
import { upgradeStandardObjects } from '../src/seed/index.ts';
import { operationsObjects } from '../src/seed/objects.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

describe('Operations upgrade role collisions', () => {
  it.each([['finance'], ['operations'], ['finance', 'operations']])(
    'preserves existing roles %s and retries only after their IDs are freed',
    async (...ids) => {
      const s = await createTestServices({ env: { TITO_SEED_DEMO: 'false' } });
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const admin = await principal(s, 'admin');
        const names = operationsObjects().map((d) => d.apiName);
        await s.apps.delete(admin, 'operations');
        for (const process of await s.approvals.listProcesses('purchase_order')) await s.approvals.deleteProcess(process.id);
        await s.db.run(`DELETE FROM objects WHERE api_name IN (${names.map(() => '?').join(', ')})`, names);
        await s.db.run("DELETE FROM roles WHERE id IN ('finance', 'operations')");
        await s.db.run("DELETE FROM settings WHERE key = 'operations_installed'");
        await s.metadata.load();

        const rep = (await s.users.getRole('sales_rep'))!;
        const customRoles = ids.map((id) => ({ ...rep, id, name: `Custom ${id}`, description: 'Existing custom role' }));
        for (const role of customRoles) await s.users.upsertRole(role);
        const customFinanceUser = ids.includes('finance')
          ? await s.users.createUser({ email: 'custom-finance@example.com', name: 'Custom Finance', roleId: 'finance', password: 'password123' })
          : null;
        const rolesBefore = await s.users.listRoles();
        const productBefore = s.metadata.get('product');

        await upgradeStandardObjects(s);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(ids.join(', ')));
        expect(await s.users.listRoles()).toEqual(rolesBefore);
        expect(s.metadata.get('product')).toEqual(productBefore);
        expect(s.metadata.get('vendor')).toBeUndefined();
        expect((await s.apps.list()).some((app) => app.id === 'operations')).toBe(false);
        expect(await s.approvals.listProcesses('purchase_order')).toEqual([]);
        expect(await s.db.get("SELECT value FROM settings WHERE key = 'operations_installed'")).toBeUndefined();

        if (customFinanceUser) await s.users.updateUser(customFinanceUser.id, { roleId: 'sales_rep' });
        for (const id of ids) await s.users.deleteRole(id);
        await upgradeStandardObjects(s);
        expect(s.metadata.get('vendor')?.isCustom).toBe(false);
        expect(await s.db.get("SELECT value FROM settings WHERE key = 'operations_installed'")).toBeDefined();
        const [process] = await s.approvals.listProcesses('purchase_order');
        expect(process?.approver).toEqual({ type: 'user', userId: (await demoUser(s, 'admin')).id });
        expect((await s.users.getRole('finance'))?.name).not.toBe('Custom finance');
      } finally {
        warn.mockRestore();
        await s.close();
      }
    },
  );

  it('does not treat installed Operations roles as collisions when the marker exists', async () => {
    const s = await createTestServices({ env: { TITO_SEED_DEMO: 'false' } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const roles = await s.users.listRoles();
      await upgradeStandardObjects(s);
      expect(warn).not.toHaveBeenCalled();
      expect(await s.users.listRoles()).toEqual(roles);
      expect(await s.db.get("SELECT value FROM settings WHERE key = 'operations_installed'")).toBeDefined();
    } finally {
      warn.mockRestore();
      await s.close();
    }
  });
});
