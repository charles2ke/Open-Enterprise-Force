import type { Translation } from '../../index.ts';

export default {
  title: '財務',
  subtitle: '{date} 時点の売掛金、買掛金、キャッシュフロー、試算表です。',
  noAccess: {
    title: '表示できる財務レコードがありません',
    body: '請求書、仕入先請求書、支払い、総勘定元帳へのアクセス権を管理者に依頼してください。',
  },
  truncated: '一部の数値は、条件に一致する最初の 10,000 件のレコードのみを対象としています。',

  kpis: {
    receivables: '売掛金',
    overdueReceivables: '期日超過の売掛金',
    payables: '買掛金',
    overduePayables: '期日超過の買掛金',
    netCashFlow: '純キャッシュフロー',
    openInvoices: { other: '未回収の請求書 {count} 件' },
    openBills: { other: '未払いの仕入先請求書 {count} 件' },
    pastDue: { other: '期日超過 {count} 件' },
    lastMonths: { other: '過去 {count} か月' },
  },

  aging: {
    title: '年齢調べ',
    chart: '期日経過日数別の未決済の売掛金と買掛金',
    current: '期日前',
    days1to30: '1–30 日',
    days31to60: '31–60 日',
    days61to90: '61–90 日',
    over90: '90 日超',
    receivables: '売掛金',
    payables: '買掛金',
  },

  cashFlow: {
    title: 'キャッシュフロー',
    chart: '月別の入金と出金',
    incoming: '入金',
    outgoing: '出金',
    net: '純額',
    empty: 'この期間の支払いはありません。',
  },

  trialBalance: {
    title: '試算表',
    account: '勘定科目',
    name: '名称',
    type: '種類',
    debit: '借方',
    credit: '貸方',
    balanced: '貸借一致',
    outOfBalance: '貸借差額 {amount}',
    empty: '転記済みの仕訳はまだありません。',
  },

  footnote:
    '売掛金は送付済みまたは一部支払済みの請求書、買掛金は承認済みまたは一部支払済みの仕入先請求書です。年齢調べは支払期日からの経過日数で集計します。試算表には転記済みの仕訳のみが含まれます。表示できるレコードのみが対象です。',
} satisfies Translation['finance'];
