import type { Translation } from '../../index.ts';

export default {
  title: '個人設定',

  profile: {
    title: 'プロフィール',
    jobTitle: '役職',
    adminHint: '名前、役職、ロールは{link}で編集できます。',
    usersLink: '設定 › ユーザー',
    askAdmin: '名前、役職、ロールの変更は管理者に依頼してください。',
  },

  password: {
    title: 'パスワードの変更',
    current: '現在のパスワード',
    new: '新しいパスワード',
    help: '8 文字以上で入力してください。',
    confirm: '新しいパスワードの確認',
    mismatch: 'パスワードが一致しません',
    submit: 'パスワードを更新',
    changed: 'パスワードを変更しました。他のセッションはログアウトされました。',
    ssoOnly: 'シングルサインオンでログインしているため、変更する titoForce のパスワードはありません。',
  },

  mfa: {
    title: '二要素認証',
    on: 'オン',
    off: 'オフ',
    ssoOnly: 'シングルサインオンでログインしているため、二要素認証は ID プロバイダーで管理されます。',
    turnedOnAt: '{date}にオンにしました',
    codesLeft: { other: 'リカバリーコード残り {count} 個' },
    lowCodes: { other: 'リカバリーコードは残り {count} 個です。認証アプリを紛失してもログインできるよう、新しいコードを生成してください。' },
    newCodes: '新しいリカバリーコード',
    turnOff: 'オフにする',
    required: 'お使いのロールでは二要素認証が必須です。',
    intro: 'パスワードでログインするときに認証アプリのコードを入力して、アカウントを保護します。',
    requiredSetup: 'お使いのロールでは二要素認証が必須です。今すぐ設定してください。設定しない場合は、次回のログイン時に設定を求められます。',
    setUp: '二要素認証を設定',
    anyCodeHelp: '認証アプリに表示される 6 桁のコード、またはリカバリーコード。',
    appCodeHelp: 'アプリに表示される titoForce 用の 6 桁のコード。',
    turnOn: 'オンにする',
    turnedOn: '二要素認証をオンにしました',
    turnedOnDetail: '二要素認証をオンにしました。他のデバイスからはログアウトされました。認証アプリを紛失した場合は、これらのリカバリーコードのいずれかでログインしてください。',
    newCodesIntro: '現在のリカバリーコードは使用できなくなります。',
    generateCodes: 'コードを生成',
    newCodesDone: '新しいリカバリーコードです。以前のコードは使用できなくなりました。',
    turnOffTitle: '二要素認証をオフにする',
    turnOffIntro: 'パスワードだけでログインするようになり、リカバリーコードは使用できなくなります。',
    turnedOff: '二要素認証をオフにしました',
  },

  appearance: {
    title: '外観',
    solid: 'このブラウザーでは半透明のガラス効果を使わず、背景を不透明にする',
  },

  language: {
    title: '言語',
    help: 'ログインするすべてのデバイスで使用される titoForce の言語です。管理者が翻訳していない表示ラベルは英語のまま表示されます。',
    browserDefault: 'ブラウザーの言語（{language}）',
  },

  defaultApp: {
    title: 'デフォルトのアプリ',
    help: 'ログイン後に表示されるアプリです。アプリランチャーでアプリを切り替えた場合も更新されます（このブラウザーに保存されます）。',
    changed: '{app}がデフォルトのアプリになりました',
  },

  ai: {
    title: 'AI プロバイダー',
    connected: '接続済み',
    offline: 'オフラインモード',
    openai: 'OpenAI 互換',
    rulesEngine: '組み込みのルールエンジン',
    endpoint: 'モデルの呼び出し先: {host}',
    configuredBy: 'プロバイダーは、管理者がサーバーの環境変数で設定します。',
  },

  access: {
    title: 'あなたのアクセス権',
    capabilities: {
      setup: '設定の管理',
      manageAutomations: '自動化、レポート、ダッシュボードの管理',
      manageAgents: 'AI エージェントの管理',
      viewSensitive: '機密項目の表示',
      requireMfa: '二要素認証が必須',
    },
    read: '参照',
    create: '作成',
    edit: '編集',
    delete: '削除',
    all: 'すべて',
    own: '自分のみ',
    footnote: '「{own}」は自分が所有するレコードを意味します。参照できないオブジェクトは表示されません。',
  },
} satisfies Translation['settings'];
