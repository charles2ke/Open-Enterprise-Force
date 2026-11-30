import type { Translation } from '../../index.ts';

export default {
  qrCode: '認証アプリ用の QR コード',
  scan: 'Google Authenticator、Microsoft Authenticator、1Password などの認証アプリで、この QR コードをスキャンしてください。',
  setupKey: 'セットアップキー',
  copySetupKey: 'セットアップキーをコピー',
  setupKeyCopied: 'セットアップキーをコピーしました',
  cantScan: 'コードをスキャンできない場合は、代わりにこのキーをアプリに入力してください。',
  copyFailed: 'コピーできませんでした。テキストを選択して手動でコピーしてください。',
  recoveryCodes: 'リカバリーコード',
  copyCodes: 'コードをコピー',
  codesCopied: 'リカバリーコードをコピーしました',
  download: 'ダウンロード',
  storeSafely: '各コードは 1 回だけ使用できます。再表示されないため、安全な場所に保管してください。',
  codeLabel: '認証コード',
  file: {
    title: 'titoForce のリカバリーコード',
    titleFor: '{account}の titoForce リカバリーコード',
    created: '作成日時：{date}',
    oneUse: '各コードは 1 回だけ使用できます。',
  },
} satisfies Translation['mfa'];
