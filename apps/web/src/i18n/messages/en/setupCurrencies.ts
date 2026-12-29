/** Setup → Currencies. */
export default {
  title: 'Currencies',
  subtitle: 'Use several currencies for opportunities, quotes, orders, invoices, bills and payments. Reports, forecasts and the general ledger convert them into the corporate currency.',
  /** The one currency totals are expressed in (Salesforce: corporate currency). */
  corporate: 'Corporate currency',
  corporateHelp: 'Reports, forecasts and the general ledger use this currency. It can’t be changed after a second currency is added.',
  corporateFixed: 'Reports, forecasts and the general ledger use this currency.',
  /** {currency}: an ISO code such as USD. */
  single: 'All amounts are in {currency}. Add a currency to let documents have one of their own.',
  add: 'Add currency',
  addTitle: 'Add a currency',
  currency: 'Currency',
  choose: 'Choose a currency…',
  /** Label of the rate input, e.g. "Value of 1 EUR in USD". */
  rate: 'Value of 1 {currency} in {corporate}',
  rateGeneric: 'Exchange rate',
  firstRateHelp: 'Applies to every date before the first dated rate.',
  cannotRemove: 'Currencies can’t be removed. Existing records keep their amounts and stay in {corporate}.',
  rates: 'Exchange rates',
  ratesHelp: 'A rate applies from its start date until the next one. Documents are converted at the rate of their own date; entries already in the ledger keep the rate they were posted at.',
  startDate: 'Starting on',
  /** Shown instead of a start date for the first rate of a currency. */
  allEarlier: 'All earlier dates',
  /** Start of an equation completed by an amount: "1 EUR = $1.10". */
  value: '1 {currency} =',
  addRate: 'Set rate',
  /** Accessible name of a delete button. */
  deleteRate: 'Delete the {currency} rate from {date}',
  deleteTitle: 'Delete this rate?',
  deleteMessage: 'Documents dated from {date} on are converted at the previous rate.',
  saved: 'Corporate currency saved',
  added: '{currency} added',
  rateSaved: 'Rate saved',
  rateDeleted: 'Rate deleted',
};
