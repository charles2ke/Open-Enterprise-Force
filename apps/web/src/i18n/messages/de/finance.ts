import type { Translation } from '../../index.ts';

export default {
  title: 'Finanzen',
  subtitle: 'Forderungen, Verbindlichkeiten, Cashflow und Summen- und Saldenliste zum {date}.',
  noAccess: {
    title: 'Keine Finanzdatensätze vorhanden',
    body: 'Bitten Sie Ihren Administrator um Zugriff auf Rechnungen, Lieferantenrechnungen, Zahlungen oder das Hauptbuch.',
  },
  truncated: 'Einige Zahlen berücksichtigen nur die ersten 10.000 passenden Datensätze.',

  kpis: {
    receivables: 'Forderungen',
    overdueReceivables: 'Überfällige Forderungen',
    payables: 'Verbindlichkeiten',
    overduePayables: 'Überfällige Verbindlichkeiten',
    netCashFlow: 'Netto-Cashflow',
    openInvoices: { one: '{count} offene Rechnung', other: '{count} offene Rechnungen' },
    openBills: { one: '{count} offene Lieferantenrechnung', other: '{count} offene Lieferantenrechnungen' },
    pastDue: { one: '{count} überfällig', other: '{count} überfällig' },
    lastMonths: { one: 'Letzter {count} Monat', other: 'Letzte {count} Monate' },
  },

  aging: {
    title: 'Altersstruktur',
    chart: 'Offene Forderungen und Verbindlichkeiten nach Tagen Überfälligkeit',
    current: 'Nicht fällig',
    days1to30: '1–30 Tage',
    days31to60: '31–60 Tage',
    days61to90: '61–90 Tage',
    over90: 'Über 90 Tage',
    receivables: 'Forderungen',
    payables: 'Verbindlichkeiten',
  },

  cashFlow: {
    title: 'Cashflow',
    chart: 'Ein- und ausgehende Zahlungen pro Monat',
    incoming: 'Eingänge',
    outgoing: 'Ausgänge',
    net: 'Netto',
    empty: 'Keine Zahlungen in diesem Zeitraum.',
  },

  trialBalance: {
    title: 'Summen- und Saldenliste',
    account: 'Konto',
    name: 'Name',
    type: 'Typ',
    debit: 'Soll',
    credit: 'Haben',
    balanced: 'Ausgeglichen',
    outOfBalance: 'Differenz von {amount}',
    empty: 'Noch keine gebuchten Buchungssätze.',
  },

  footnote:
    'Forderungen sind gesendete oder teilweise bezahlte Rechnungen; Verbindlichkeiten sind genehmigte oder teilweise bezahlte Lieferantenrechnungen. Die Altersstruktur zählt die Tage seit dem Fälligkeitsdatum. Die Summen- und Saldenliste enthält nur gebuchte Buchungssätze. Berücksichtigt werden nur Datensätze, die Sie sehen können.',
} satisfies Translation['finance'];
