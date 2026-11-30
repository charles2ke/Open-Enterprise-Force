import type { Translation } from '../../index.ts';

export default {
  title: '項目権限',
  help: 'ここで制限しない限り、項目は編集可能です。機密項目は、ロールに表示権限がない限り非表示になります。ロールが参照できるオブジェクトのみが表示されます。',
  setupAccess: '設定へのアクセス権を持つロールは、すべての項目を参照・編集できます。',
  filterLabel: 'オブジェクトと項目を絞り込み',
  filterPlaceholder: 'オブジェクトと項目を絞り込み…',
  noMatches: '絞り込み条件に一致するオブジェクトや項目はありません',
  empty: {
    title: '表示するオブジェクトがありません',
    text: 'まず、ロールにオブジェクトの参照アクセス権を付与してください。',
  },
  access: {
    edit: '編集可能',
    read: '参照のみ',
    none: '非表示',
  },
  fieldAccess: '{field}のアクセス権',
  summary: {
    hidden: { other: '非表示 {count} 件' },
    readOnly: { other: '参照のみ {count} 件' },
    allEditable: 'すべての項目を編集可能',
  },
  reset: '{object}の項目権限をリセット',
  noFields: 'このオブジェクトには項目がありません。',
  showing: { other: '{count} 件中 {shown} 件の項目を表示しています。' },
  sensitive: '機密',
  formula: '数式',
  rollup: '積み上げ集計',
  calculatedHint: '計算項目は編集できません。',
  notes: {
    nameAndRequired: 'レコード名の一部であり、{objects}の作成に必須のため、編集可能にしておく必要があります。',
    required: '{objects}の作成に必須のため、編集可能にしておく必要があります。',
    inName: 'レコード名の一部のため、非表示にできません。',
    requiredNotReadOnly: '{objects}の作成に必須のため、参照のみにはできません。',
  },
} satisfies Translation['setupFieldPermissions'];
