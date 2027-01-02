import { describe, expect, it, vi } from 'vitest';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';

async function writeAfterDefinitionChange(
  s: Services,
  write: () => Promise<unknown>,
  change: () => Promise<unknown>,
): Promise<void> {
  const internals = s.records as unknown as { validateReferences: (...args: unknown[]) => Promise<void> };
  const validate = internals.validateReferences.bind(s.records);
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const ready = new Promise<void>((resolve) => { entered = resolve; });
  const spy = vi.spyOn(internals, 'validateReferences').mockImplementation(async (...args: unknown[]) => {
    entered();
    await gate;
    await validate(...args);
  });
  const pendingWrite = write();
  try {
    await ready;
    await change();
  } finally {
    release();
    spy.mockRestore();
  }
  await expect(pendingWrite).rejects.toThrow(/Configuration .* changed/);
}

describe('record writes against changing definitions on SQLite', () => {
  it('rejects a create prepared before its object is deleted', async () => {
    const s = await createTestServices({ env: { TITO_DATABASE_URL: 'sqlite::memory:' } });
    try {
      const admin = await principal(s, 'admin');
      await s.metadata.createCustomObject({ label: 'Stale Object', apiName: 'stale_object' });

      await writeAfterDefinitionChange(
        s,
        () => s.records.create(admin, 'stale_object', { name: 'Orphan' }),
        () => s.metadata.deleteObject('stale_object'),
      );

      expect(await s.db.get('SELECT id FROM records WHERE object_api_name = ?', ['stale_object'])).toBeUndefined();
    } finally {
      await s.close();
    }
  });

  it('rejects an update prepared before its field is deleted', async () => {
    const s = await createTestServices({ env: { TITO_DATABASE_URL: 'sqlite::memory:' } });
    try {
      const admin = await principal(s, 'admin');
      await s.metadata.createCustomObject({ label: 'Stale Field Object', apiName: 'stale_field_object' });
      await s.metadata.addField('stale_field_object', { apiName: 'stale_code', label: 'Stale Code', type: 'text' });
      const record = await s.records.create(admin, 'stale_field_object', { name: 'Existing' });

      await writeAfterDefinitionChange(
        s,
        () => s.records.update(admin, 'stale_field_object', record.id, { stale_code: 'Too late' }),
        () => s.metadata.deleteField('stale_field_object', 'stale_code'),
      );

      expect((await s.records.getRaw(record.id))!.fields.stale_code).toBeUndefined();
    } finally {
      await s.close();
    }
  });

  it('rejects a changed field definition with the same revision timestamp', async () => {
    const s = await createTestServices({ env: { TITO_DATABASE_URL: 'sqlite::memory:' } });
    try {
      const admin = await principal(s, 'admin');
      await s.metadata.createCustomObject({ label: 'Same Revision', apiName: 'same_revision' });
      await s.metadata.addField('same_revision', { apiName: 'code', label: 'Code', type: 'text' });
      const { updatedAt } = s.metadata.require('same_revision');
      await writeAfterDefinitionChange(
        s,
        () => s.records.create(admin, 'same_revision', { name: 'Too late', code: 'A' }),
        async () => {
          await s.metadata.updateField('same_revision', 'code', { label: 'Revised Code' });
          await s.db.run('UPDATE objects SET updated_at = ? WHERE api_name = ?', [updatedAt, 'same_revision']);
          await s.metadata.load();
        },
      );
      expect(await s.db.get('SELECT id FROM records WHERE object_api_name = ?', ['same_revision'])).toBeUndefined();
    } finally {
      await s.close();
    }
  });
});
