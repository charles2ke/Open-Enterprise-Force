import { isDeepStrictEqual } from 'node:util';
import type { AutomationInput } from '../automation/engine.ts';
import type { Db } from '../db/database.ts';
import { nowIso } from '../util.ts';

type PaymentTarget = 'invoice' | 'vendor_bill';

export function paymentAutomation(lookup: PaymentTarget, legacy = false): AutomationInput {
  const invoice = lookup === 'invoice';
  const paid = `IF(BLANKVALUE(related.${lookup}.balance_due, 0) <= 0, 'Paid', 'Partially Paid')`;
  return {
    name: invoice ? 'Apply customer payments' : 'Apply vendor payments',
    description: invoice
      ? 'Marks the invoice Paid or Partially Paid when an incoming payment is recorded against it.'
      : 'Marks the vendor bill Paid or Partially Paid when an outgoing payment is recorded against it.',
    object: 'payment',
    trigger: { type: 'saved', watchFields: ['amount', lookup] },
    conditions: { match: 'all', rules: [{ field: lookup, op: 'is_not_empty' }] },
    actions: [{
      type: 'update_related',
      lookupField: lookup,
      fields: { status: `{{${legacy ? paid : `IF(related.${lookup}.status == 'Void', 'Void', ${paid})`}}}` },
    }],
    active: true,
  };
}

/** Upgrade only exact old defaults, retaining their IDs, enabled state and any concurrent edits. */
export async function upgradePaymentAutomations(db: Db): Promise<void> {
  const rows = await db.all<{ id: string; definition: string }>("SELECT id, definition FROM automations WHERE object_api_name = 'payment'");
  for (const row of rows) {
    let input: AutomationInput;
    try {
      input = JSON.parse(row.definition) as AutomationInput;
    } catch {
      continue;
    }
    if (!input || typeof input !== 'object') continue;
    for (const lookup of ['invoice', 'vendor_bill'] as const) {
      const { active: _active, ...actual } = input;
      const { active: _legacyActive, ...legacy } = paymentAutomation(lookup, true);
      if (!isDeepStrictEqual(actual, legacy)) continue;
      const upgraded = { ...input, actions: paymentAutomation(lookup).actions };
      await db.run('UPDATE automations SET definition = ?, updated_at = ? WHERE id = ? AND definition = ?', [
        JSON.stringify(upgraded), nowIso(), row.id, row.definition,
      ]);
      break;
    }
  }
}
