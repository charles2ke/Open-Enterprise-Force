import type { Translation } from '../../index.ts';

export default {
  title: 'Finanzas',
  subtitle: 'Cuentas por cobrar, cuentas por pagar, flujo de caja y balance de comprobación a {date}.',
  noAccess: {
    title: 'No hay registros financieros que mostrar',
    body: 'Pida a su administrador acceso a facturas, facturas de proveedor, pagos o el libro mayor.',
  },
  truncated: 'Algunas cifras solo incluyen los primeros 10.000 registros coincidentes.',

  kpis: {
    receivables: 'Cuentas por cobrar',
    overdueReceivables: 'Cuentas por cobrar vencidas',
    payables: 'Cuentas por pagar',
    overduePayables: 'Cuentas por pagar vencidas',
    netCashFlow: 'Flujo de caja neto',
    openInvoices: { one: '{count} factura abierta', other: '{count} facturas abiertas' },
    openBills: { one: '{count} factura de proveedor abierta', other: '{count} facturas de proveedor abiertas' },
    pastDue: { one: '{count} vencida', other: '{count} vencidas' },
    lastMonths: { one: 'Último {count} mes', other: 'Últimos {count} meses' },
  },

  aging: {
    title: 'Antigüedad de saldos',
    chart: 'Cuentas por cobrar y por pagar abiertas por días de vencimiento',
    current: 'Sin vencer',
    days1to30: '1–30 días',
    days31to60: '31–60 días',
    days61to90: '61–90 días',
    over90: 'Más de 90 días',
    receivables: 'Por cobrar',
    payables: 'Por pagar',
  },

  cashFlow: {
    title: 'Flujo de caja',
    chart: 'Pagos entrantes y salientes por mes',
    incoming: 'Entradas',
    outgoing: 'Salidas',
    net: 'Neto',
    empty: 'No hay pagos en este período.',
  },

  trialBalance: {
    title: 'Balance de comprobación',
    account: 'Cuenta',
    name: 'Nombre',
    type: 'Tipo',
    debit: 'Debe',
    credit: 'Haber',
    balanced: 'Cuadrado',
    outOfBalance: 'Descuadre de {amount}',
    empty: 'Aún no hay asientos contabilizados.',
  },

  footnote:
    'Las cuentas por cobrar son las facturas enviadas o pagadas parcialmente; las cuentas por pagar son las facturas de proveedor aprobadas o pagadas parcialmente. La antigüedad cuenta los días transcurridos desde la fecha de vencimiento. El balance de comprobación solo incluye asientos contabilizados. Solo se incluyen los registros que usted puede ver.',
} satisfies Translation['finance'];
