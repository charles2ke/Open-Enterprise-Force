import type { Translation } from '../../index.ts';

export default {
  title: '連携',
  subtitle: 'メール、カレンダー、電話、ファイル。プロバイダーはサーバーの環境変数で設定します。',
  intro: '各ユーザーは {link} で、自分のメールボックスとカレンダーの接続、電話番号の追加、カレンダーリンクの取得を行います。',
  settingsLink: '個人設定',
  setWith: '環境変数：',
  configured: '設定済み',
  notConfigured: '未設定',

  server: {
    title: 'サーバー',
    secretKeySet: 'シークレットキー設定済み',
    noSecretKey: 'シークレットキー未設定',
    publicAddress: '公開アドレス',
    publicAddressHelp:
      'Google と Microsoft でのサインイン、カレンダーリンク、Twilio の Webhook はこのアドレスを使用します。そのため、ユーザーやプロバイダーが titoForce にアクセスするときのアドレスを指定する必要があります。',
    noSecretKeyWarning:
      '接続済みアカウントのパスワードとトークンは、データベースに保存されたキーで暗号化されます。データベースのコピーだけでそれらが漏洩しないよう、シークレットキーを設定してください。本番環境では、設定するまでアカウントを接続できません。',
  },

  relay: {
    title: 'メールリレー',
    on: 'メールボックスを接続していないユーザーは {from} から送信し、返信は各自のアドレスに届きます。',
    off: 'リレーがない場合、titoForce からメールを送信できるのはメールボックスを接続したユーザーだけです。メールの記録は引き続き全員が行えます。',
  },

  sync: {
    title: '同期とファイル',
    interval: {
      other: '接続済みアカウントは {count} 分ごとに同期されます。ファイルのサイズは 1 件あたり最大 {size} です。',
    },
    manual: '自動同期はオフです。各ユーザーが手動でアカウントを同期します。ファイルのサイズは 1 件あたり最大 {size} です。',
  },

  google: {
    help: 'Gmail と Google カレンダー。Google Cloud で Gmail API と Google Calendar API を有効にし、種類が「ウェブ アプリケーション」の OAuth クライアントを次のリダイレクト URI で作成してください。',
    redirect: 'Google のリダイレクト URI',
    verification:
      'titoForce は Gmail の読み取りを要求しますが、これは Google が制限付きスコープとして扱う権限です。OAuth アプリが Google Workspace の内部アプリでない限り、ほかのユーザーが接続できるようにするには Google による確認が必要です。',
  },

  microsoft: {
    help: 'Microsoft Graph 経由の Outlook のメールと予定表。Microsoft Entra ID で、クライアント シークレットと次の Web リダイレクト URI を設定したアプリを登録してください。',
    redirect: 'Microsoft のリダイレクト URI',
    permissions:
      '委任されたアクセス許可：User.Read、Mail.Read、Mail.Send、Calendars.ReadWrite、offline_access。TITO_MICROSOFT_TENANT にテナント ID を設定しない場合、アプリは任意の組織ディレクトリ内のアカウントを受け入れる必要があります。',
  },

  twilio: {
    title: 'Twilio による電話',
    on: '通話は {number} から発信されます。クリック発信では、まず本人の電話が呼び出され、本人が 1 を押すと Twilio が顧客につなぎます。この番号への着信は、発信者のレコードの所有者の電話で鳴ります。不明な発信者からの着信と、電話番号が未登録の所有者宛ての着信は、最初の管理者に転送されます。',
    off: 'クリック発信と着信の記録。Twilio がない場合、各ユーザーが通話を手動で記録します。',
    webhook: '番号の「A call comes in」Webhook（HTTP POST）',
    webhookLabel: 'Twilio 音声 Webhook',
    signature: 'titoForce は各通話のステータスコールバックを自動で設定します。リクエストは、公開アドレスを含む Twilio の署名で検証されます。',
  },

  accounts: {
    title: '接続済みアカウント',
    empty: 'メールボックスやカレンダーを接続したユーザーはまだいません。',
    table: 'プロバイダー別の接続済みアカウント',
    provider: 'プロバイダー',
    accounts: 'アカウント数',
    failing: '同期エラーあり',
  },
} satisfies Translation['setupIntegrations'];
