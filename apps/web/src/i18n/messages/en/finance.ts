import { plural } from '../../plural.ts';

export default {
  /** Page title: the company's financial statements. */
  title: 'Financials',
  /** {date}: the date the figures are calculated for, e.g. "Jun 3, 2025". */
  subtitle: 'Receivables, payables, cash flow and the trial balance as of {date}.',
  noAccess: {
    title: 'No financial records to show',
    body: 'Ask your administrator for access to invoices, vendor bills, payments or the general ledger.',
  },
  truncated: 'Some figures only include the first 10,000 matching records.',

  /** Headline figures. */
  kpis: {
    /** Money customers owe the company. */
    receivables: 'Accounts receivable',
    overdueReceivables: 'Overdue receivables',
    /** Money the company owes vendors. */
    payables: 'Accounts payable',
    overduePayables: 'Overdue payables',
    /** Incoming minus outgoing payments. */
    netCashFlow: 'Net cash flow',
    openInvoices: plural({ one: '{count} open invoice', other: '{count} open invoices' }),
    openBills: plural({ one: '{count} open bill', other: '{count} open bills' }),
    /** Below an overdue amount: how many invoices or bills are past their due date. */
    pastDue: plural({ other: '{count} past due' }),
    lastMonths: plural({ one: 'Last {count} month', other: 'Last {count} months' }),
  },

  /** Open balances grouped by how many days they are past the due date. */
  aging: {
    title: 'Aging',
    chart: 'Open receivables and payables by days past due',
    /** Not yet due. */
    current: 'Current',
    days1to30: '1–30 days',
    days31to60: '31–60 days',
    days61to90: '61–90 days',
    over90: '90+ days',
    receivables: 'Receivables',
    payables: 'Payables',
  },

  cashFlow: {
    title: 'Cash flow',
    chart: 'Incoming and outgoing payments by month',
    incoming: 'Incoming',
    outgoing: 'Outgoing',
    net: 'Net',
    empty: 'No payments in this period.',
  },

  /** Accounting report listing the debit or credit balance of every general ledger account. */
  trialBalance: {
    title: 'Trial balance',
    /** Column header: the GL account number. */
    account: 'Account',
    name: 'Name',
    type: 'Type',
    debit: 'Debit',
    credit: 'Credit',
    /** Badge: total debits equal total credits. */
    balanced: 'Balanced',
    /** {amount}: the difference between total debits and credits. */
    outOfBalance: 'Out of balance by {amount}',
    empty: 'No posted journal entries yet.',
  },

  /** “Sent”, “Partially Paid” and “Approved” are invoice and vendor bill statuses. */
  footnote:
    'Receivables are invoices that are Sent or Partially Paid; payables are vendor bills that are Approved or Partially Paid. Aging counts days past the due date. The trial balance includes posted journal entries only. Only records you can see are included.',
};
