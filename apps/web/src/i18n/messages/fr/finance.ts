import type { Translation } from '../../index.ts';

export default {
  title: 'Finances',
  subtitle: 'Créances clients, dettes fournisseurs, trésorerie et balance générale au {date}.',
  noAccess: {
    title: 'Aucun enregistrement financier à afficher',
    body: 'Demandez à votre administrateur l’accès aux factures, aux factures fournisseurs, aux paiements ou au grand livre.',
  },
  truncated: 'Certains chiffres n’incluent que les 10 000 premiers enregistrements correspondants.',

  kpis: {
    receivables: 'Créances clients',
    overdueReceivables: 'Créances échues',
    payables: 'Dettes fournisseurs',
    overduePayables: 'Dettes fournisseurs échues',
    netCashFlow: 'Flux de trésorerie net',
    openInvoices: { one: '{count} facture ouverte', other: '{count} factures ouvertes' },
    openBills: { one: '{count} facture fournisseur ouverte', other: '{count} factures fournisseurs ouvertes' },
    pastDue: { one: '{count} en retard', other: '{count} en retard' },
    lastMonths: { one: '{count} dernier mois', other: '{count} derniers mois' },
  },

  aging: {
    title: 'Balance âgée',
    chart: 'Créances et dettes ouvertes par nombre de jours de retard',
    current: 'Non échu',
    days1to30: '1–30 jours',
    days31to60: '31–60 jours',
    days61to90: '61–90 jours',
    over90: 'Plus de 90 jours',
    receivables: 'Créances',
    payables: 'Dettes',
  },

  cashFlow: {
    title: 'Trésorerie',
    chart: 'Paiements entrants et sortants par mois',
    incoming: 'Entrées',
    outgoing: 'Sorties',
    net: 'Net',
    empty: 'Aucun paiement sur cette période.',
  },

  trialBalance: {
    title: 'Balance générale',
    account: 'Compte',
    name: 'Nom',
    type: 'Type',
    debit: 'Débit',
    credit: 'Crédit',
    balanced: 'Équilibrée',
    outOfBalance: 'Écart de {amount}',
    empty: 'Aucune écriture comptabilisée pour le moment.',
  },

  footnote:
    'Les créances sont les factures envoyées ou partiellement payées ; les dettes sont les factures fournisseurs approuvées ou partiellement payées. L’ancienneté compte les jours écoulés depuis la date d’échéance. La balance générale n’inclut que les écritures comptabilisées. Seuls les enregistrements que vous pouvez voir sont inclus.',
} satisfies Translation['finance'];
