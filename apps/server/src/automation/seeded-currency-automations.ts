import type { AutomationInput } from './engine.ts';

const money = (expr: string) => `{{CONCAT('$', TEXT(ROUND(BLANKVALUE(${expr}, 0), 2)))}}`;

/** Canonical definitions also guard the one-time currency migration against customized automations. */
export const SEEDED_CURRENCY_AUTOMATIONS = {
  celebrateWonDeals: {
    name: 'Celebrate won deals',
    description: 'Notifies sales managers when an opportunity is closed won.',
    object: 'opportunity',
    trigger: { type: 'saved', watchFields: ['stage'] },
    conditions: { match: 'all', rules: [{ field: 'stage', op: 'eq', value: 'Closed Won' }] },
    actions: [{ type: 'notify', to: 'role:sales_manager', title: '🎉 Deal won: {{record.name}}', body: "{{owner.name}} closed {{record.name}} for {{CONCAT('$', TEXT(ROUND(BLANKVALUE(record.amount, 0), 0)))}}." }],
    active: true,
  },
  invoicePaid: {
    name: 'Invoice paid',
    description: 'Tells the invoice owner when an invoice is paid in full.',
    object: 'invoice',
    trigger: { type: 'updated', watchFields: ['status'] },
    conditions: { match: 'all', rules: [{ field: 'status', op: 'eq', value: 'Paid' }] },
    actions: [{ type: 'notify', to: 'owner', title: '💰 Invoice paid: {{record.name}}', body: `{{related.account.name}} paid ${money('record.total')}.` }],
    active: true,
  },
  orderShipped: {
    name: 'Order shipped',
    description: 'Tells the sales order owner when the order ships.',
    object: 'sales_order',
    trigger: { type: 'updated', watchFields: ['status'] },
    conditions: { match: 'all', rules: [{ field: 'status', op: 'eq', value: 'Shipped' }] },
    actions: [{ type: 'notify', to: 'owner', title: '🚚 Order shipped: {{record.name}}', body: `{{related.account.name}} · ${money('record.total')}` }],
    active: true,
  },
  readyToInvoice: {
    name: 'Ready to invoice',
    description: 'Asks finance to invoice an order once it is delivered.',
    object: 'sales_order',
    trigger: { type: 'updated', watchFields: ['status'] },
    conditions: { match: 'all', rules: [{ field: 'status', op: 'eq', value: 'Delivered' }] },
    actions: [{ type: 'notify', to: 'role:finance', title: '🧾 Ready to invoice: {{record.name}}', body: `{{related.account.name}} received order {{record.name}} (${money('record.total')}).` }],
    active: true,
  },
} satisfies Record<string, AutomationInput>;
