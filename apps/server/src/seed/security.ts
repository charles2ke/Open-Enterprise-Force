import type { ObjectPermission, RoleDef, RolePermissions } from '@titoforce/shared';

const FULL: ObjectPermission = { read: 'all', create: true, edit: 'all', delete: 'all' };
/** Read everything, change what you own (typical "public read only" sharing). */
const TEAM: ObjectPermission = { read: 'all', create: true, edit: 'own', delete: 'own' };
/** Read and edit everything, but only delete your own records. */
const SHARED: ObjectPermission = { read: 'all', create: true, edit: 'all', delete: 'own' };
const OWN: ObjectPermission = { read: 'own', create: true, edit: 'own', delete: 'own' };
const READ: ObjectPermission = { read: 'all', create: false, edit: 'none', delete: 'none' };
const NONE: ObjectPermission = { read: 'none', create: false, edit: 'none', delete: 'none' };

const SALES = ['account', 'contact', 'lead', 'opportunity', 'quote', 'quote_line_item', 'product'];
const SERVICE = ['case', 'knowledge_article'];
const MARKETING = ['campaign', 'web_form'];
const WORK = ['project', 'work_item'];
const PEOPLE = ['department', 'employee', 'time_off_request', 'performance_review', 'job_requisition', 'candidate'];
const ORDERS = ['sales_order', 'sales_order_line', 'shipment'];
const INVENTORY = ['warehouse', 'inventory_item', 'stock_movement'];
const PROCUREMENT = ['vendor', 'purchase_order', 'purchase_order_line', 'goods_receipt'];
const FINANCE = ['invoice', 'invoice_line', 'vendor_bill', 'payment', 'gl_account', 'journal_entry', 'journal_line'];
/** Objects of the Operations (ERP) app. */
export const OPERATIONS = [...ORDERS, ...INVENTORY, ...PROCUREMENT, ...FINANCE];
/** Roles added with the Operations app. */
export const OPERATIONS_ROLES = ['finance', 'operations'];

function perms(base: Partial<Omit<RolePermissions, 'objects'>>, defaults: ObjectPermission, objects: Record<string, ObjectPermission>): RolePermissions {
  const all = [...SALES, ...SERVICE, ...MARKETING, ...WORK, ...PEOPLE, ...OPERATIONS, 'activity'];
  const out: Record<string, ObjectPermission> = { '*': defaults };
  for (const o of all) out[o] = objects[o] ?? defaults;
  return { setup: false, viewSensitive: false, manageAutomations: false, manageAgents: false, ...base, objects: out };
}

const each = (names: string[], p: ObjectPermission) => Object.fromEntries(names.map((n) => [n, p]));
const AGENT_WRITE: ObjectPermission = { read: 'all', create: true, edit: 'all', delete: 'none' };
/** Sales teams track orders and see stock and customer invoices; purchasing and the ledger stay with operations and finance. */
const SALES_OPERATIONS = { ...each(OPERATIONS, NONE), ...each(INVENTORY, READ), invoice: READ, invoice_line: READ };

/** Directory-style HR access for everyone: see colleagues and departments, request your own time off. */
const SELF_SERVICE = {
  department: READ,
  employee: READ,
  time_off_request: OWN,
  performance_review: OWN,
  job_requisition: NONE,
  candidate: NONE,
};

export function standardRoles(): RoleDef[] {
  return [
    {
      id: 'admin',
      name: 'System Administrator',
      description: 'Full access, including setup, security, automations and AI agents.',
      permissions: perms({ setup: true, viewSensitive: true, manageAutomations: true, manageAgents: true }, FULL, {}),
    },
    {
      id: 'sales_manager',
      name: 'Sales Manager',
      description: 'Manages the sales team: full access to sales data, read access to service.',
      permissions: perms({ manageAutomations: true }, READ, {
        ...each(SALES, FULL),
        product: READ,
        ...each(MARKETING, READ),
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        time_off_request: TEAM,
        performance_review: TEAM,
        // Hiring managers open requisitions and submit them for HR approval.
        job_requisition: TEAM,
        ...SALES_OPERATIONS,
        ...each(ORDERS, FULL),
        payment: READ,
        activity: SHARED,
      }),
    },
    {
      id: 'sales_rep',
      name: 'Sales Representative',
      description: 'Works leads and opportunities. Sees all sales data, edits own records.',
      permissions: perms({}, READ, {
        ...each(SALES, TEAM),
        product: READ,
        campaign: READ,
        web_form: NONE,
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        ...SALES_OPERATIONS,
        ...each(ORDERS, TEAM),
        activity: TEAM,
      }),
    },
    {
      id: 'support_agent',
      name: 'Support Agent',
      description: 'Works the case queue and maintains the knowledge base.',
      permissions: perms({}, READ, {
        case: SHARED,
        knowledge_article: SHARED,
        contact: TEAM,
        ...each(['lead', 'opportunity', 'quote', 'quote_line_item'], READ),
        web_form: NONE,
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        ...SALES_OPERATIONS,
        ...each(ORDERS, READ),
        activity: TEAM,
      }),
    },
    {
      id: 'marketing',
      name: 'Marketing',
      description: 'Runs campaigns, forms and lead generation.',
      permissions: perms({}, READ, {
        ...each(MARKETING, FULL),
        lead: FULL,
        contact: TEAM,
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        job_requisition: TEAM,
        ...each(OPERATIONS, NONE),
        activity: TEAM,
      }),
    },
    {
      id: 'hr_manager',
      name: 'HR Manager',
      description: 'Manages workers, time off, reviews and recruiting, including compensation.',
      permissions: perms({ viewSensitive: true }, READ, {
        ...each(PEOPLE, FULL),
        ...each(WORK, TEAM),
        web_form: NONE,
        ...each(OPERATIONS, NONE),
        activity: TEAM,
      }),
    },
    {
      id: 'employee',
      name: 'Employee',
      description: 'Self-service: directory, time off, projects and knowledge.',
      permissions: perms({}, NONE, {
        ...SELF_SERVICE,
        ...each(WORK, TEAM),
        knowledge_article: READ,
        product: READ,
        activity: OWN,
      }),
    },
    {
      id: 'ai_agent',
      name: 'AI Agent',
      description: 'Used by agents launched from automations. Cannot sign in, delete data or see sensitive fields.',
      permissions: perms({}, READ, {
        ...each([...SALES, ...SERVICE, ...MARKETING, ...WORK, ...ORDERS, ...INVENTORY, ...PROCUREMENT], AGENT_WRITE),
        // Agents can read the books but never create invoices, payments or journal entries on their own.
        ...each(FINANCE, READ),
        employee: READ,
        department: READ,
        time_off_request: NONE,
        performance_review: NONE,
        job_requisition: READ,
        candidate: NONE,
        activity: AGENT_WRITE,
      }),
    },
    {
      id: 'finance',
      name: 'Finance',
      description: 'Runs invoicing, payables, payments and the general ledger; approves purchase orders.',
      permissions: perms({}, READ, {
        ...each(FINANCE, FULL),
        ...each(PROCUREMENT, FULL),
        ...each(ORDERS, READ),
        ...each(INVENTORY, READ),
        ...each(MARKETING, NONE),
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        activity: TEAM,
      }),
    },
    {
      id: 'operations',
      name: 'Operations',
      description: 'Runs purchasing, warehouses, inventory and order fulfillment.',
      permissions: perms({}, READ, {
        ...each(ORDERS, FULL),
        ...each(INVENTORY, FULL),
        ...each(PROCUREMENT, SHARED),
        ...each(FINANCE, NONE),
        invoice: READ,
        invoice_line: READ,
        vendor_bill: READ,
        product: TEAM,
        ...each(MARKETING, NONE),
        ...each(WORK, TEAM),
        ...SELF_SERVICE,
        activity: TEAM,
      }),
    },
  ];
}
