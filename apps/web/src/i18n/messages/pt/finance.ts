import type { Translation } from '../../index.ts';

export default {
  title: 'Finanças',
  subtitle: 'Contas a receber, contas a pagar, fluxo de caixa e balancete em {date}.',
  noAccess: {
    title: 'Nenhum registro financeiro para mostrar',
    body: 'Peça ao seu administrador acesso a faturas, faturas de fornecedor, pagamentos ou ao razão geral.',
  },
  truncated: 'Alguns valores incluem apenas os primeiros 10.000 registros correspondentes.',

  kpis: {
    receivables: 'Contas a receber',
    overdueReceivables: 'Contas a receber vencidas',
    payables: 'Contas a pagar',
    overduePayables: 'Contas a pagar vencidas',
    netCashFlow: 'Fluxo de caixa líquido',
    openInvoices: { one: '{count} fatura em aberto', other: '{count} faturas em aberto' },
    openBills: { one: '{count} fatura de fornecedor em aberto', other: '{count} faturas de fornecedor em aberto' },
    pastDue: { one: '{count} vencida', other: '{count} vencidas' },
    lastMonths: { one: 'Último {count} mês', other: 'Últimos {count} meses' },
  },

  aging: {
    title: 'Análise de vencimentos',
    chart: 'Contas a receber e a pagar em aberto por dias de atraso',
    current: 'A vencer',
    days1to30: '1–30 dias',
    days31to60: '31–60 dias',
    days61to90: '61–90 dias',
    over90: 'Mais de 90 dias',
    receivables: 'A receber',
    payables: 'A pagar',
  },

  cashFlow: {
    title: 'Fluxo de caixa',
    chart: 'Pagamentos recebidos e efetuados por mês',
    incoming: 'Entradas',
    outgoing: 'Saídas',
    net: 'Líquido',
    empty: 'Nenhum pagamento neste período.',
  },

  trialBalance: {
    title: 'Balancete',
    account: 'Conta',
    name: 'Nome',
    type: 'Tipo',
    debit: 'Débito',
    credit: 'Crédito',
    balanced: 'Balanceado',
    outOfBalance: 'Diferença de {amount}',
    empty: 'Nenhum lançamento contabilizado ainda.',
  },

  footnote:
    'Contas a receber são as faturas enviadas ou parcialmente pagas; contas a pagar são as faturas de fornecedor aprovadas ou parcialmente pagas. A análise de vencimentos conta os dias desde a data de vencimento. O balancete inclui apenas lançamentos contabilizados. Somente os registros que você pode ver são incluídos.',
} satisfies Translation['finance'];
