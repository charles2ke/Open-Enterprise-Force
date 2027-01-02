import type { CrmRecord } from './types.ts';

/** How amounts in an organization are expressed. */
export interface CurrencySettings {
  /** The currency reports, forecasts and the general ledger use (ISO 4217). */
  corporate: string;
  /** Currencies documents can be in, including the corporate one. */
  active: string[];
  /** Documents have a currency of their own. While off, every amount is in the corporate currency. */
  enabled: boolean;
}

export const DEFAULT_CURRENCY: CurrencySettings = { corporate: 'USD', active: ['USD'], enabled: false };

/** The value of one unit of a currency in the corporate currency, from a date until the next rate. */
export interface CurrencyRate {
  currency: string;
  startDate: string;
  rate: number;
}

export interface CurrencyStatus extends CurrencySettings {
  rates: CurrencyRate[];
}

export interface CurrencyInput {
  /** Only while several currencies are off. */
  corporate?: string;
  /** Currencies to add, with their rate for all dates before the first dated rate. */
  add?: { currency: string; rate: number }[];
}

/** The start date of the rate that applies to every earlier date. */
export const BASE_RATE_DATE = '1900-01-01';

/** The field holding a document's currency; documents without a value are in the corporate currency. */
export const CURRENCY_FIELD = 'currency_code';

export interface CurrencyDocument {
  /** The date whose rate converts the document; without one, the day it was created. */
  date: string | null;
  /** Lookups a new document takes its currency from. */
  from: string[];
}

/** Standard objects whose records have a currency of their own. */
export const CURRENCY_DOCUMENTS: Record<string, CurrencyDocument> = {
  opportunity: { date: 'close_date', from: [] },
  quote: { date: null, from: ['opportunity'] },
  sales_order: { date: 'order_date', from: ['opportunity'] },
  purchase_order: { date: 'order_date', from: [] },
  invoice: { date: 'invoice_date', from: ['sales_order'] },
  vendor_bill: { date: 'bill_date', from: ['purchase_order'] },
  payment: { date: 'payment_date', from: ['invoice', 'vendor_bill'] },
};

/** Lines are in the currency of the document they belong to: the lookup to it (also its object). */
export const CURRENCY_LINES: Record<string, string> = {
  quote_line_item: 'quote',
  sales_order_line: 'sales_order',
  purchase_order_line: 'purchase_order',
  invoice_line: 'invoice',
};

/**
 * The currency of a record's amounts; null when it is not known, because the user may not see the currency of a document
 * or no record is given. Other objects' amounts are in the corporate currency.
 */
export function amountCurrency(settings: CurrencySettings, object: string, record?: Pick<CrmRecord, 'currency'> | null): string | null {
  if (record?.currency) return record.currency.code;
  return settings.enabled && (Object.hasOwn(CURRENCY_DOCUMENTS, object) || Object.hasOwn(CURRENCY_LINES, object)) ? null : settings.corporate;
}
