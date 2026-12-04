import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { type ApiRecord, findRecords, openInApp, pickView, signIn, snap } from './helpers.ts';

/** The record of `object` with exactly this name. */
async function byName(request: APIRequestContext, object: string, name: string): Promise<ApiRecord> {
  const records = await findRecords(request, object, 'name', name);
  expect(records, `${object} named ${name}`).toHaveLength(1);
  return records[0]!;
}

async function get(request: APIRequestContext, object: string, id: string): Promise<ApiRecord> {
  const res = await request.get(`/api/records/${object}/${id}`);
  expect(res.ok(), `get ${object}`).toBe(true);
  return ((await res.json()) as { record: ApiRecord }).record;
}

async function create(request: APIRequestContext, object: string, fields: Record<string, unknown>): Promise<ApiRecord> {
  const res = await request.post(`/api/records/${object}`, { data: { fields } });
  expect(res.status(), `create ${object}: ${await res.text()}`).toBe(201);
  return ((await res.json()) as { record: ApiRecord }).record;
}

const inOperations = (page: Page, path: string) => openInApp(page, 'operations', path);

/** The next document number after the demo data's, e.g. "PO-3006"; a retry gets a different one. */
const docNumber = (prefix: string, first: number) => `${prefix}-${first + 10 * test.info().retry}`;
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = () => day();
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

test('shows the Operations home with its dashboard', async ({ page }) => {
  await signIn(page, 'mateo');
  await page.goto('/app/operations');
  await expect(page.getByRole('heading', { name: /, Mateo$/ })).toBeVisible();
  const quickLinks = page.getByRole('navigation', { name: 'Quick links' });
  for (const object of ['Sales Orders', 'Inventory Items', 'Purchase Orders', 'Invoices']) await expect(quickLinks.getByRole('link', { name: object })).toBeVisible();
  // Operations has no access to the general ledger, so it isn't offered.
  await expect(quickLinks.getByRole('link', { name: 'Journal Entries' })).toHaveCount(0);
  for (const widget of ['Open receivables', 'Open payables', 'Inventory value', 'Invoiced by month', 'Stock value by warehouse']) await expect(page.getByText(widget, { exact: true })).toBeVisible();
  await snap(page, '37-operations-home');
});

test('shows receivables, payables, cash flow and the trial balance on the Financials page', async ({ page }) => {
  await signIn(page, 'benjamin');
  await page.goto('/app/operations');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Financials' }).click();
  await expect(page).toHaveURL(/\/finance$/);
  await expect(page.getByRole('heading', { name: 'Financials' })).toBeVisible();
  for (const kpi of ['Accounts receivable', 'Overdue receivables', 'Accounts payable', 'Overdue payables', 'Net cash flow']) await expect(page.getByText(kpi, { exact: true })).toBeVisible();
  await expect(page.getByText('$199,850', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Open receivables and payables by days past due' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Incoming and outgoing payments by month' })).toBeVisible();
  await expect(page.getByRole('table').getByRole('link', { name: 'Accounts Receivable' })).toBeVisible();
  await expect(page.getByText('Balanced', { exact: true })).toBeVisible();
  await snap(page, '38-financials');

  // Operations can see invoices and vendor bills, but not payments or the general ledger.
  await signIn(page, 'mateo');
  await page.reload();
  await expect(page.getByText('Accounts payable', { exact: true })).toBeVisible();
  await expect(page.getByText('Aging', { exact: true })).toBeVisible();
  await expect(page.getByText('Net cash flow', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Trial balance', { exact: true })).toHaveCount(0);
});

test('tracks sales orders on a board and shows an order with its lines, shipments and invoices', async ({ page }) => {
  await signIn(page, 'mateo');
  await inOperations(page, '/o/sales_order');
  await pickView(page, 'Order Board');
  for (const status of ['Draft', 'Confirmed', 'In Fulfillment', 'Shipped', 'Delivered']) await expect(page.getByRole('listitem', { name: status })).toBeVisible();
  await expect(page.getByRole('listitem', { name: 'In Fulfillment' }).getByRole('link', { name: 'SO-5003' })).toBeVisible();
  // A lane totals its orders' totals (a formula of lines, tax and shipping), not the first currency field.
  const drafts = await findRecords(page.request, 'sales_order', 'status', 'Draft');
  const draftTotal = drafts.reduce((sum, r) => sum + (r.fields.total as number), 0);
  expect(draftTotal).toBeGreaterThan(1000);
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1 });
  await expect(page.getByRole('listitem', { name: 'Draft' }).locator('header')).toContainText(usd.format(draftTotal));
  await snap(page, '39-sales-order-board');

  const order = await byName(page.request, 'sales_order', 'SO-5001');
  await page.goto(`/r/${order.id}`);
  await expect(page.getByRole('heading', { name: 'SO-5001' })).toBeVisible();
  await snap(page, '40-sales-order');
  await page.getByRole('tab', { name: /^Related/ }).click();
  for (const list of ['Order Lines', 'Shipments', 'Invoices']) await expect(page.getByRole('heading', { name: new RegExp(`^${list} \\(`) })).toBeVisible();
  await expect(page.getByRole('link', { name: 'SHP-6001' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'INV-7001' })).toBeVisible();
  await snap(page, '40-sales-order-related');
});

test('lists inventory below its reorder point', async ({ page }) => {
  await signIn(page, 'mateo');
  await inOperations(page, '/o/inventory_item');
  await pickView(page, 'Low Stock');
  await expect(page.getByRole('link', { name: 'Dash Camera Kit · RNO' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fleet Telematics Gateway · RTM' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Rugged Field Tablet · RNO' })).toHaveCount(0);
  await snap(page, '41-low-stock');
});

test('submits a purchase order for approval and finance approves it', async ({ page, browser }) => {
  // Mateo (operations) drafts a purchase order and submits it from its record page.
  const mateo = await browser.newPage();
  await signIn(mateo, 'mateo');
  const vendor = await byName(mateo.request, 'vendor', 'Northwind Components');
  const name = docNumber('PO', 3006);
  const po = await create(mateo.request, 'purchase_order', { name, vendor: vendor.id, order_date: today(), expected_date: day(21), shipping: 150 });
  expect(po.fields.status).toBe('Draft');
  await create(mateo.request, 'purchase_order_line', { name: 'Tablet Charging Dock', purchase_order: po.id, quantity: 40, unit_cost: 54 });
  await inOperations(mateo, `/r/${po.id}`);
  await expect(mateo.getByRole('heading', { name })).toBeVisible();
  await mateo.getByRole('button', { name: 'Submit for approval' }).click();
  const submit = mateo.getByRole('dialog', { name: 'Submit for approval' });
  await expect(submit.getByText('Purchase order approval')).toBeVisible();
  await submit.getByLabel('Comment').fill('Docks for the Helix Biotech order.');
  await submit.getByRole('button', { name: 'Submit' }).click();
  await expect(mateo.getByText('Waiting on Benjamin Cole')).toBeVisible();
  expect((await get(mateo.request, 'purchase_order', po.id)).fields.status).toBe('Pending Approval');
  await mateo.close();

  // Benjamin (finance) approves it from his approvals inbox.
  await signIn(page, 'benjamin');
  await inOperations(page, '/approvals');
  const item = page.getByRole('listitem').filter({ hasText: name });
  await expect(item).toBeVisible();
  await expect(item.getByText('Docks for the Helix Biotech order.')).toBeVisible();
  await snap(page, '42-purchase-order-approval');
  await item.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(item).toHaveCount(0);

  const approved = await get(page.request, 'purchase_order', po.id);
  expect(approved.fields).toMatchObject({ status: 'Approved', total: 40 * 54 + 150 });
  expect(approved.fields.approved_date).toMatch(isoDate);
});

test('receiving goods adds stock and completes the purchase order', async ({ page }) => {
  await signIn(page, 'mateo');
  const vendor = await byName(page.request, 'vendor', 'Shenzhen Embedded Co.');
  const warehouse = await byName(page.request, 'warehouse', 'Reno Distribution Center');
  const item = await byName(page.request, 'inventory_item', 'Fleet Telematics Gateway · RNO');
  const onHand = Number(item.fields.on_hand);
  const name = docNumber('PO', 3007);
  const po = await create(page.request, 'purchase_order', {
    name,
    vendor: vendor.id,
    status: 'Ordered',
    order_date: day(-12),
    approved_date: day(-11),
    expected_date: today(),
    warehouse: warehouse.id,
    shipping: 600,
    notes: 'Restock gateways for the Northstar Energy rollout.',
  });
  await create(page.request, 'purchase_order_line', { name: 'Fleet Telematics Gateway', purchase_order: po.id, quantity: 100, unit_cost: 205 });

  const receipts = [docNumber('GR', 4004), docNumber('GR', 4005)];
  await create(page.request, 'goods_receipt', { name: receipts[0], purchase_order: po.id, inventory_item: item.id, quantity: 60, received_date: day(-1) });
  expect((await get(page.request, 'purchase_order', po.id)).fields).toMatchObject({ status: 'Partially Received', quantity_received: 60 });
  await create(page.request, 'goods_receipt', { name: receipts[1], purchase_order: po.id, inventory_item: item.id, quantity: 40, received_date: today() });
  expect((await get(page.request, 'purchase_order', po.id)).fields).toMatchObject({ status: 'Received', quantity_received: 100, received_percent: 100 });

  const after = await get(page.request, 'inventory_item', item.id);
  expect(after.fields.on_hand).toBe(onHand + 100);
  expect(after.fields.last_movement_date).toMatch(isoDate);

  await inOperations(page, `/r/${po.id}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await snap(page, '43-purchase-order');
  await page.getByRole('tab', { name: /^Related/ }).click();
  await expect(page.getByRole('heading', { name: 'Goods Receipts (2)' })).toBeVisible();
  await expect(page.getByRole('link', { name: receipts[1] })).toBeVisible();
});

test('plans purchase order deliveries on a timeline', async ({ page }) => {
  await signIn(page, 'mateo');
  await inOperations(page, '/o/purchase_order');
  await pickView(page, 'Delivery Timeline');
  // Each row has the order's name and a bar from its order date to its expected delivery.
  const row = page.getByRole('listitem').filter({ hasText: 'PO-3004' });
  await expect(row.getByRole('link', { name: 'PO-3004' }).last()).toHaveAttribute('title', /^PO-3004: .+ – .+$/);
  await snap(page, '44-purchase-order-timeline');
});

test('customer payments settle an invoice', async ({ page }) => {
  await signIn(page, 'benjamin');
  const account = await byName(page.request, 'account', 'Acme Robotics');
  const name = docNumber('INV', 7014);
  const payments = [docNumber('PAY', 8101), docNumber('PAY', 8102)];
  const invoice = await create(page.request, 'invoice', { name, account: account.id, status: 'Sent', invoice_date: today(), payment_terms: 'Net 30', tax_rate: 8 });
  expect(invoice.fields.due_date).toMatch(isoDate);
  await create(page.request, 'invoice_line', { name: 'Implementation Services (per day)', invoice: invoice.id, quantity: 5, unit_price: 1_800 });
  await create(page.request, 'invoice_line', { name: 'Rugged Field Tablet', invoice: invoice.id, quantity: 4, unit_price: 1_150 });
  const total = 14_688; // (5 × 1,800 + 4 × 1,150) plus 8% tax
  expect((await get(page.request, 'invoice', invoice.id)).fields).toMatchObject({ total, balance_due: total });

  await create(page.request, 'payment', { name: payments[0], direction: 'Incoming', payment_date: today(), amount: 5_000, method: 'Card', invoice: invoice.id });
  expect((await get(page.request, 'invoice', invoice.id)).fields).toMatchObject({ status: 'Partially Paid', amount_paid: 5_000, balance_due: total - 5_000 });

  // An outgoing payment can't be applied to an invoice.
  const wrong = await page.request.post('/api/records/payment', { data: { fields: { name: `${payments[0]}-X`, direction: 'Outgoing', payment_date: today(), amount: 10, invoice: invoice.id } } });
  expect(wrong.status()).toBe(400);
  expect(await wrong.text()).toContain('Incoming payments apply to invoices');

  await inOperations(page, `/r/${invoice.id}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Partially Paid', { exact: true }).first()).toBeVisible();
  await snap(page, '45-invoice');

  await create(page.request, 'payment', { name: payments[1], direction: 'Incoming', payment_date: today(), amount: total - 5_000, method: 'Bank Transfer', invoice: invoice.id });
  expect((await get(page.request, 'invoice', invoice.id)).fields).toMatchObject({ status: 'Paid', balance_due: 0 });
  await page.reload();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
});
