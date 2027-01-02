import type { Db } from '../db/database.ts';

/** Deployment holds the exclusive lock until its data-loss checks and metadata changes commit. */
export async function lockDeploymentRecords(tx: Db, exclusive = false): Promise<void> {
  if (tx.dialect === 'postgres') {
    await tx.get(`SELECT pg_advisory_xact_lock${exclusive ? '' : '_shared'}(hashtextextended(current_schema() || ':' || ?, 0))`, ['deployment-record-writes']);
  }
}
