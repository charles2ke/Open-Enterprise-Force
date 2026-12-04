import type { CrmRecord, RecordData } from '@titoforce/shared';
import type { Principal } from '../platform/principal.ts';
import type { Services } from '../services.ts';
import type { DemoUserKey, DemoUsers } from './demo-data.ts';

/** Helpers of `seedDemoData` shared with the Operations demo data. */
export interface DemoContext {
  s: Services;
  users: DemoUsers;
  make: (key: string | null, object: string, owner: DemoUserKey, createdDaysAgo: number, fields: RecordData) => Promise<CrmRecord>;
  ref: (key: string) => string;
  /** ISO date `n` days from today (negative = past). */
  day: (n: number) => string;
  ago: (days: number) => string;
  as: (u: DemoUserKey) => Principal;
  nextPhone: () => string;
}

const domainOf = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.example`;
const TERMS_DAYS: Record<string, number> = { 'Due on Receipt': 0, 'Net 15': 15, 'Net 30': 30, 'Net 60': 60 };
const round2 = (n: number) => Math.round(n * 100) / 100;

// [key, name, code, list price, unit cost, description]
const HARDWARE: [string, string, string, number, number, string][] = [
  ['gateway', 'Fleet Telematics Gateway', 'TF-HW-GW', 480, 210, 'LTE vehicle gateway that streams GPS and engine data into titoForce.'],
  ['tablet', 'Rugged Field Tablet', 'TF-HW-TAB', 1_150, 640, '10-inch rugged tablet with the titoForce mobile app preinstalled.'],
  ['tags', 'Asset Tracking Tags (10-pack)', 'TF-HW-TAG', 220, 85, 'Bluetooth tags for tools, trailers and containers.'],
  ['camera', 'Dash Camera Kit', 'TF-HW-CAM', 390, 170, 'Dual-facing dash camera with automatic incident upload.'],
  ['dock', 'Tablet Charging Dock', 'TF-HW-DOCK', 160, 55, 'Vehicle mount and charging dock for the rugged tablet.'],
];
const hardware = (key: string) => HARDWARE.find((h) => h[0] === key)!;

// [key, name, code, city, country]
const WAREHOUSES: [string, string, string, string, string][] = [
  ['reno', 'Reno Distribution Center', 'RNO', 'Reno', 'United States'],
  ['rotterdam', 'Rotterdam Hub', 'RTM', 'Rotterdam', 'Netherlands'],
  ['austin', 'Austin Service Depot', 'AUS', 'Austin', 'United States'],
];

// [product, warehouse, bin, reorder point, reorder quantity, opening stock]
const STOCK: [string, string, string, number, number, number][] = [
  ['gateway', 'reno', 'A-01', 40, 150, 90],
  ['tablet', 'reno', 'A-02', 20, 40, 45],
  ['tags', 'reno', 'B-01', 60, 300, 120],
  ['camera', 'reno', 'B-02', 40, 120, 50],
  ['dock', 'reno', 'C-01', 20, 150, 70],
  ['gateway', 'rotterdam', 'R-01', 20, 100, 25],
  ['tablet', 'rotterdam', 'R-02', 10, 30, 18],
  ['tags', 'rotterdam', 'R-03', 30, 100, 80],
  ['gateway', 'austin', 'S-01', 10, 30, 30],
  ['tablet', 'austin', 'S-02', 5, 20, 12],
  ['dock', 'austin', 'S-03', 5, 20, 14],
];

// [key, name, category, status, payment terms, contact first name, last name, city, country, notes]
const VENDORS: [string, string, string, string, string, string, string, string, string, string][] = [
  ['shenzhen', 'Shenzhen Embedded Co.', 'Hardware', 'Active', 'Net 60', 'Wei', 'Zhang', 'Shenzhen', 'China', 'Contract manufacturer for gateways and tablets.'],
  ['lumen', 'Lumen Optics', 'Hardware', 'Active', 'Net 30', 'Haruto', 'Sato', 'Osaka', 'Japan', 'Dash camera supplier.'],
  ['northwind', 'Northwind Components', 'Components', 'Active', 'Net 30', 'Laura', 'Peters', 'Portland', 'United States', 'Docks, mounts and cable assemblies.'],
  ['atlas', 'Atlas Freight', 'Logistics', 'Active', 'Net 15', 'Tomás', 'Rivera', 'Long Beach', 'United States', 'Ocean and inland freight.'],
  ['cloudnine', 'CloudNine Hosting', 'Software', 'Active', 'Net 30', 'Aoife', 'Byrne', 'Dublin', 'Ireland', 'Production hosting for the titoForce cloud.'],
  ['brightwire', 'Brightwire Cables', 'Components', 'On Hold', 'Net 30', 'Sam', 'Okafor', 'Monterrey', 'Mexico', 'On hold after two late deliveries.'],
];

// [number, vendor, warehouse, status, ordered (days ago), expected (days from today), approved (days ago), shipping, lines: [product, quantity, unit cost], notes]
const PURCHASE_ORDERS: [string, string, string, string, number, number, number | null, number, [string, number, number][], string][] = [
  ['3001', 'shenzhen', 'reno', 'Received', 75, -45, 74, 1_200, [['gateway', 200, 205], ['tags', 300, 82]], 'Quarterly restock for the Reno distribution center.'],
  ['3002', 'lumen', 'reno', 'Partially Received', 30, 10, 29, 0, [['camera', 120, 168]], 'The second half ships with the next container.'],
  ['3003', 'northwind', 'reno', 'Ordered', 9, 12, 8, 350, [['dock', 150, 54]], ''],
  ['3004', 'shenzhen', 'rotterdam', 'Draft', 1, 40, null, 900, [['gateway', 100, 205]], 'Restock Rotterdam: gateways are below the reorder point.'],
  ['3005', 'shenzhen', 'austin', 'Approved', 3, 25, 2, 400, [['tablet', 40, 630]], 'Spare tablets for the Austin service depot.'],
];

// [number, purchase order, inventory item, quantity, received (days ago)]
const RECEIPTS: [string, string, string, number, number][] = [
  ['4001', '3001', 'gateway_reno', 200, 44],
  ['4002', '3001', 'tags_reno', 300, 44],
  ['4003', '3002', 'camera_reno', 60, 6],
];

// [number, account, opportunity, owner, warehouse, status, ordered (days ago), requested (days from today), shipping, ship to, lines: [product, quantity, unit price]]
const SALES_ORDERS: [string, string, string, DemoUserKey, string, string, number, number, number, string, [string, number, number][]][] = [
  ['5001', 'acme', 'acme_initial', 'james', 'reno', 'Delivered', 40, -25, 950, 'Acme Robotics\n2100 Assembly Drive\nDetroit, MI 48201', [['gateway', 120, 480], ['tablet', 20, 1_150], ['dock', 20, 160]]],
  ['5002', 'northstar', 'northstar_platform', 'priya', 'reno', 'Shipped', 12, 2, 700, 'Northstar Energy\n800 Refinery Road\nHouston, TX 77002', [['gateway', 80, 480], ['camera', 80, 390]]],
  ['5003', 'summit', 'summit_commerce', 'maria', 'reno', 'In Fulfillment', 5, 7, 400, 'Summit Retail Group\n55 Market Street\nDenver, CO 80202', [['tags', 150, 220]]],
  ['5004', 'helix', 'helix_starter', 'james', 'austin', 'Confirmed', 2, 14, 250, 'Helix Biotech\n10 Science Park\nSan Diego, CA 92121', [['tablet', 10, 1_150], ['dock', 10, 160]]],
  ['5005', 'globex', 'globex_sales', 'priya', 'rotterdam', 'Draft', 0, 30, 600, 'Globex Financial EMEA\n12 Rue de la Paix\n75002 Paris, France', [['gateway', 40, 480]]],
];

// [number, sales order, status, carrier, shipped (days ago), delivered (days ago), tracking number]
const SHIPMENTS: [string, string, string, string, number | null, number | null, string][] = [
  ['6001', '5001', 'Delivered', 'UPS', 30, 27, '1Z4F821E0393816620'],
  ['6002', '5002', 'Shipped', 'FedEx', 3, null, '771244109035'],
  ['6003', '5003', 'Packed', 'DHL', null, null, ''],
];

type Payment = [number, number | null, string];
// [number, account, sales order, status, invoiced (days ago), terms, tax rate, lines: [product, description, quantity, unit price], payments: [days ago, amount (null = balance), method]]
const INVOICES: [string, string, string | null, string, number, string, number, [string | null, string, number, number][], Payment[]][] = [
  ['7001', 'acme', '5001', 'Partially Paid', 26, 'Net 30', 0, [], [[10, 40_000, 'Bank Transfer']]],
  ['7002', 'northstar', '5002', 'Sent', 3, 'Net 30', 8.25, [], []],
  ['7003', 'summit', null, 'Sent', 50, 'Net 15', 0, [['support', 'Premium Support (annual)', 1, 12_000], ['implementation', 'Implementation Services (per day)', 5, 1_600]], []],
  ['7004', 'globex', null, 'Paid', 120, 'Net 30', 0, [['enterprise', 'Platform — Enterprise (per user / year)', 100, 1_500]], [[88, null, 'Bank Transfer']]],
  ['7005', 'initech', null, 'Sent', 45, 'Net 30', 0, [['ai', 'AI Agents Add-on (per user / year)', 50, 360]], []],
  ['7006', 'helix', null, 'Partially Paid', 130, 'Net 30', 0, [['service', 'Service Hub Add-on (per user / year)', 40, 600]], [[95, 10_000, 'Check']]],
  ['7007', 'quantum', null, 'Sent', 100, 'Net 30', 0, [['professional', 'Platform — Professional (per user / year)', 30, 900]], []],
  ['7008', 'acme', null, 'Paid', 160, 'Net 30', 0, [['implementation', 'Implementation Services (per day)', 10, 1_800]], [[128, null, 'Bank Transfer']]],
  ['7009', 'initech', null, 'Paid', 170, 'Net 15', 0, [['support', 'Premium Support (annual)', 1, 12_000]], [[150, null, 'Card']]],
  ['7010', 'quantum', null, 'Paid', 60, 'Net 30', 0, [['professional', 'Platform — Professional (per user / year)', 20, 900]], [[40, null, 'Bank Transfer']]],
  ['7011', 'globex', null, 'Paid', 35, 'Net 15', 0, [['implementation', 'Implementation Services (per day)', 15, 1_800]], [[20, null, 'Bank Transfer']]],
  ['7012', 'northstar', null, 'Draft', 0, 'Net 30', 0, [['implementation', 'Implementation Services (per day)', 4, 1_800]], []],
  ['7013', 'summit', null, 'Void', 60, 'Net 30', 0, [['professional', 'Platform — Professional (per user / year)', 10, 900]], []],
];

// [number, vendor, purchase order, status, billed (days ago), terms (days), amount, GL account, description, payments]
const BILLS: [string, string, string | null, string, number, number, number, string, string, Payment[]][] = [
  ['9001', 'shenzhen', '3001', 'Partially Paid', 44, 60, 66_800, 'inventory', 'PO-3001: 200 gateways and 300 tag packs, including freight to Reno.', [[20, 30_000, 'Bank Transfer']]],
  ['9002', 'lumen', '3002', 'Approved', 6, 30, 10_080, 'inventory', 'PO-3002: first 60 dash camera kits.', []],
  ['9003', 'atlas', null, 'Paid', 40, 15, 2_350, 'freight', 'Inbound ocean freight for PO-3001.', [[26, null, 'Bank Transfer']]],
  ['9004', 'cloudnine', null, 'Approved', 12, 30, 8_400, 'hosting', 'Production hosting, this month.', []],
  ['9005', 'cloudnine', null, 'Approved', 42, 30, 8_400, 'hosting', 'Production hosting, last month.', []],
  ['9006', 'northwind', null, 'Draft', 2, 30, 3_150, 'cogs', 'Cable assemblies for dock kits.', []],
  ['9007', 'cloudnine', null, 'Paid', 72, 30, 8_400, 'hosting', 'Production hosting.', [[45, null, 'Bank Transfer']]],
  ['9008', 'cloudnine', null, 'Paid', 102, 30, 8_400, 'hosting', 'Production hosting.', [[75, null, 'Bank Transfer']]],
  ['9009', 'cloudnine', null, 'Paid', 132, 30, 8_200, 'hosting', 'Production hosting.', [[105, null, 'Bank Transfer']]],
  ['9010', 'cloudnine', null, 'Paid', 162, 30, 8_200, 'hosting', 'Production hosting.', [[135, null, 'Bank Transfer']]],
  ['9011', 'atlas', null, 'Paid', 150, 15, 1_850, 'freight', 'Outbound freight to customers.', [[140, null, 'Card']]],
];

// [key, number, name, type, description]
const GL_ACCOUNTS: [string, string, string, string, string][] = [
  ['cash', '1000', 'Cash — Operating', 'Asset', 'Main operating bank account.'],
  ['ar', '1100', 'Accounts Receivable', 'Asset', 'Amounts owed by customers.'],
  ['inventory', '1300', 'Inventory', 'Asset', 'Hardware held in warehouses, at cost.'],
  ['equipment', '1500', 'Equipment', 'Asset', ''],
  ['ap', '2000', 'Accounts Payable', 'Liability', 'Amounts owed to vendors.'],
  ['payroll', '2100', 'Accrued Payroll', 'Liability', ''],
  ['sales_tax', '2200', 'Sales Tax Payable', 'Liability', ''],
  ['stock', '3000', 'Common Stock', 'Equity', ''],
  ['retained', '3100', 'Retained Earnings', 'Equity', ''],
  ['subscriptions', '4000', 'Subscription Revenue', 'Revenue', 'Platform and add-on subscriptions.'],
  ['hardware', '4100', 'Hardware Revenue', 'Revenue', 'Gateways, tablets, tags and cameras.'],
  ['services', '4200', 'Services Revenue', 'Revenue', 'Implementation and support services.'],
  ['cogs', '5000', 'Cost of Goods Sold', 'Expense', 'Cost of hardware shipped to customers.'],
  ['salaries', '6000', 'Salaries and Wages', 'Expense', ''],
  ['hosting', '6100', 'Hosting and Infrastructure', 'Expense', ''],
  ['freight', '6200', 'Freight and Shipping', 'Expense', ''],
];

// [number, memo, source, days ago, status, lines: [GL account, debit, credit]]
const JOURNAL: [string, string, string, number, string, [string, number, number][]][] = [
  ['0001', 'Opening balances', 'Manual', 180, 'Posted', [['cash', 1_250_000, 0], ['inventory', 180_000, 0], ['equipment', 85_000, 0], ['stock', 0, 1_000_000], ['retained', 0, 515_000]]],
  ['0002', 'Subscription and services invoices for the quarter', 'Sales', 90, 'Posted', [['ar', 247_000, 0], ['subscriptions', 0, 211_000], ['services', 0, 36_000]]],
  ['0003', 'Customer receipts', 'Sales', 60, 'Posted', [['cash', 190_000, 0], ['ar', 0, 190_000]]],
  ['0004', 'Inventory received on PO-3001', 'Purchasing', 44, 'Posted', [['inventory', 65_600, 0], ['freight', 3_550, 0], ['ap', 0, 69_150]]],
  ['0005', 'Hosting bills', 'Purchasing', 42, 'Posted', [['hosting', 33_200, 0], ['ap', 0, 33_200]]],
  ['0006', 'Payroll', 'Payroll', 30, 'Posted', [['salaries', 185_000, 0], ['cash', 0, 185_000]]],
  ['0007', 'Hardware sale SO-5001 and cost of goods sold', 'Sales', 26, 'Posted', [['ar', 84_750, 0], ['hardware', 0, 84_750], ['cogs', 39_100, 0], ['inventory', 0, 39_100]]],
  ['0008', 'Vendor payments', 'Purchasing', 20, 'Posted', [['ap', 32_350, 0], ['cash', 0, 32_350]]],
  ['0009', 'Month-end payroll accrual', 'Payroll', 1, 'Draft', [['salaries', 92_500, 0], ['payroll', 0, 92_500]]],
];

/**
 * Operations (ERP) demo data: hardware stock in three warehouses, vendors and purchase orders, customer orders and
 * shipments, invoices, vendor bills, payments and a small general ledger. Values the Operations automations would
 * set (statuses, due dates, last movement dates) are filled in directly because demo records are written silently.
 */
export async function seedOperationsData({ s, users, make, ref, day, ago, as, nextPhone }: DemoContext): Promise<void> {
  for (const [key, name, code, price, , description] of HARDWARE) {
    await make(`prd:${key}`, 'product', 'mateo', 200, { name, product_code: code, family: 'Hardware', list_price: price, active: true, description });
  }
  for (const [key, name, code, city, country] of WAREHOUSES) {
    await make(`whs:${key}`, 'warehouse', 'mateo', 400, { name, code, city, country, manager: users.mateo.id, active: true });
  }
  for (const [product, warehouse, bin, reorderPoint, reorderQuantity] of STOCK) {
    const [, name, code, , cost] = hardware(product);
    const whCode = WAREHOUSES.find((w) => w[0] === warehouse)![2];
    await make(`itm:${product}_${warehouse}`, 'inventory_item', 'mateo', 180, {
      name: `${name} · ${whCode}`,
      product: ref(`prd:${product}`),
      warehouse: ref(`whs:${warehouse}`),
      sku: `${code}-${whCode}`,
      bin_location: bin,
      reorder_point: reorderPoint,
      reorder_quantity: reorderQuantity,
      unit_cost: cost,
    });
  }

  const lastMovement = new Map<string, { id: string; daysAgo: number }>();
  const move = async (item: string, type: string, quantity: number, daysAgo: number, name: string, links: RecordData = {}) => {
    const movement = await make(null, 'stock_movement', 'mateo', daysAgo, { name, inventory_item: ref(`itm:${item}`), type, quantity, movement_date: day(-daysAgo), ...links });
    if (daysAgo <= (lastMovement.get(item)?.daysAgo ?? Number.POSITIVE_INFINITY)) lastMovement.set(item, { id: movement.id, daysAgo });
  };
  for (const [product, warehouse, , , , opening] of STOCK) await move(`${product}_${warehouse}`, 'Adjustment', opening, 150, 'Opening balance');

  // ----- Procurement -----
  for (const [key, name, category, status, terms, first, last, city, country, notes] of VENDORS) {
    const domain = domainOf(name);
    await make(`ven:${key}`, 'vendor', 'mateo', 300, {
      name,
      category,
      status,
      payment_terms: terms,
      contact_name: `${first} ${last}`,
      email: `${first.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()}@${domain}`,
      phone: nextPhone(),
      website: `https://www.${domain}`,
      city,
      country,
      notes,
    });
  }
  for (const [number, vendor, warehouse, status, ordered, expected, approved, shipping, lines, notes] of PURCHASE_ORDERS) {
    await make(`pur:${number}`, 'purchase_order', 'mateo', ordered, {
      name: `PO-${number}`,
      vendor: ref(`ven:${vendor}`),
      status,
      order_date: day(-ordered),
      expected_date: day(expected),
      approved_date: approved === null ? null : day(-approved),
      warehouse: ref(`whs:${warehouse}`),
      shipping,
      notes: notes || null,
    });
    for (const [product, quantity, cost] of lines) {
      await make(null, 'purchase_order_line', 'mateo', ordered, { name: hardware(product)[1], purchase_order: ref(`pur:${number}`), product: ref(`prd:${product}`), quantity, unit_cost: cost });
    }
  }
  for (const [number, po, item, quantity, received] of RECEIPTS) {
    const receipt = await make(`grc:${number}`, 'goods_receipt', 'mateo', received, {
      name: `GR-${number}`,
      purchase_order: ref(`pur:${po}`),
      inventory_item: ref(`itm:${item}`),
      quantity,
      received_date: day(-received),
    });
    await move(item, 'Receipt', quantity, received, `Receipt GR-${number}`, { goods_receipt: receipt.id });
  }

  // ----- Orders and shipments -----
  for (const [number, account, opportunity, owner, warehouse, status, ordered, requested, shipping, shipTo, lines] of SALES_ORDERS) {
    await make(`sor:${number}`, 'sales_order', owner, ordered, {
      name: `SO-${number}`,
      account: ref(`acc:${account}`),
      opportunity: ref(`opp:${opportunity}`),
      status,
      order_date: day(-ordered),
      requested_date: day(requested),
      warehouse: ref(`whs:${warehouse}`),
      ship_to: shipTo,
      shipping,
    });
    for (const [product, quantity, price] of lines) {
      await make(null, 'sales_order_line', owner, ordered, { name: hardware(product)[1], sales_order: ref(`sor:${number}`), product: ref(`prd:${product}`), quantity, unit_price: price });
    }
  }
  for (const [number, order, status, carrier, shipped, delivered, tracking] of SHIPMENTS) {
    const so = SALES_ORDERS.find((o) => o[0] === order)!;
    const shipment = await make(`shp:${number}`, 'shipment', 'mateo', shipped ?? 1, {
      name: `SHP-${number}`,
      sales_order: ref(`sor:${order}`),
      warehouse: ref(`whs:${so[4]}`),
      status,
      carrier,
      tracking_number: tracking || null,
      ship_date: shipped === null ? null : day(-shipped),
      delivered_date: delivered === null ? null : day(-delivered),
    });
    if (shipped === null) continue;
    for (const [product, quantity] of so[10]) await move(`${product}_${so[4]}`, 'Shipment', quantity, shipped, `Ship SHP-${number}`, { shipment: shipment.id });
  }
  await move('tablet_reno', 'Return', 2, 10, 'RMA-118: return from Acme Robotics');
  await move('gateway_rotterdam', 'Adjustment', -10, 20, 'Cycle count: damaged in transit');
  for (const [item, { id, daysAgo }] of lastMovement) {
    await s.records.update(as('mateo'), 'inventory_item', ref(`itm:${item}`), { last_movement: id, last_movement_date: day(-daysAgo) }, { silent: true, timestamp: ago(daysAgo) });
  }

  // ----- Finance -----
  for (const [key, number, name, type, description] of GL_ACCOUNTS) {
    await make(`gla:${key}`, 'gl_account', 'benjamin', 365, { account_number: number, account_name: name, account_type: type, active: true, description: description || null });
  }
  let paymentNumber = 8000;
  const pay = async (daysAgo: number, amount: number, method: string, target: RecordData) =>
    make(null, 'payment', 'benjamin', daysAgo, { name: `PAY-${++paymentNumber}`, payment_date: day(-daysAgo), amount: round2(amount), method, reference: `REF-${20_000 + paymentNumber}`, ...target });

  for (const [number, account, order, status, invoiced, terms, taxRate, ownLines, payments] of INVOICES) {
    const so = order ? SALES_ORDERS.find((o) => o[0] === order)! : null;
    const lines: [string | null, string, number, number][] = so
      ? [...so[10].map(([p, q, price]): [string, string, number, number] => [p, hardware(p)[1], q, price]), [null, 'Shipping and handling', 1, so[8]]]
      : ownLines;
    await make(`inv:${number}`, 'invoice', 'benjamin', invoiced, {
      name: `INV-${number}`,
      account: ref(`acc:${account}`),
      sales_order: order ? ref(`sor:${order}`) : null,
      status,
      invoice_date: day(-invoiced),
      payment_terms: terms,
      due_date: day(-invoiced + TERMS_DAYS[terms]!),
      tax_rate: taxRate || null,
    });
    for (const [product, description, quantity, price] of lines) {
      await make(null, 'invoice_line', 'benjamin', invoiced, { name: description, invoice: ref(`inv:${number}`), product: product ? ref(`prd:${product}`) : null, quantity, unit_price: price });
    }
    const subtotal = lines.reduce((sum, [, , q, p]) => sum + q * p, 0);
    let balance = round2(subtotal + round2((subtotal * taxRate) / 100));
    for (const [daysAgo, amount, method] of payments) {
      const paid = amount ?? balance;
      balance = round2(balance - paid);
      await pay(daysAgo, paid, method, { direction: 'Incoming', invoice: ref(`inv:${number}`) });
    }
  }

  paymentNumber = 8100;
  for (const [number, vendor, po, status, billed, termsDays, amount, gl, description, payments] of BILLS) {
    await make(`bil:${number}`, 'vendor_bill', 'benjamin', billed, {
      name: `BILL-${number}`,
      vendor: ref(`ven:${vendor}`),
      purchase_order: po ? ref(`pur:${po}`) : null,
      status,
      bill_date: day(-billed),
      due_date: day(-billed + termsDays),
      amount,
      expense_account: ref(`gla:${gl}`),
      description,
    });
    let balance = amount;
    for (const [daysAgo, paidAmount, method] of payments) {
      const paid = paidAmount ?? balance;
      balance = round2(balance - paid);
      await pay(daysAgo, paid, method, { direction: 'Outgoing', vendor_bill: ref(`bil:${number}`) });
    }
  }

  for (const [number, memo, source, daysAgo, status, lines] of JOURNAL) {
    const entry = await make(`jen:${number}`, 'journal_entry', 'benjamin', daysAgo, { name: `JE-${number}`, entry_date: day(-daysAgo), status: 'Draft', source, memo });
    for (const [gl, debit, credit] of lines) {
      const account = GL_ACCOUNTS.find((a) => a[0] === gl)!;
      await make(null, 'journal_line', 'benjamin', daysAgo, { name: account[2], journal_entry: entry.id, gl_account: ref(`gla:${gl}`), debit: debit || null, credit: credit || null });
    }
    // Entries are posted once their lines balance (the "Balanced to post" validation rule).
    if (status === 'Posted') await s.records.update(as('benjamin'), 'journal_entry', entry.id, { status: 'Posted' }, { silent: true, timestamp: ago(daysAgo) });
  }
}
