import type { Translation } from '../../index.ts';

export default {
  title: 'GraphQL API',
  subtitle: 'レコード、その関連レコード、結合テーブルを 1 回のリクエストで読み取ります。API は読み取り専用で、サインインしたユーザーのアクセス権で応答します。',
  query: 'クエリ',
  variables: '変数 (JSON)',
  variablesInvalid: '変数は JSON オブジェクトである必要があります。',
  run: 'クエリを実行',
  runHint: 'Ctrl+Enter でクエリを実行します。',
  result: '結果',
  resultEmpty: 'クエリを実行すると結果が表示されます。',
  examples: '例',
  chooseExample: '例を読み込む…',
  example: {
    deals: '取引先と所有者付きの商談',
    accounts: '取引先責任者付きの取引先',
    table: '結合テーブル {name}',
    schema: 'スキーマのすべてのルート項目',
  },
  fields: 'ルート項目',
  fieldsFilter: '項目を絞り込む',
  endpoint: 'エンドポイント: {endpoint}',
  endpointHelp:
    'Web アプリやモバイルアプリと同様にサインインして、query と variables を含む JSON 本文を送信します。各オブジェクトには <object>(id) と <object>_list(filter, q, sort, page, pageSize)、各結合テーブルには table_<apiName> があります。',
} satisfies Translation['setupGraphql'];
