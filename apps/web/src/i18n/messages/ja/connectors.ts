import type { Translation } from '../../index.ts';

export default {
  nav: 'コネクタ',
  kind: {
    slack: 'Slack',
    teams: 'Microsoft Teams',
    tito_docs: 'TitoDocs',
  },

  setup: {
    title: 'コネクタ',
    subtitle:
      '組織全体で Slack、Microsoft Teams、TitoDocs を接続します。ユーザーはレコードをそこに共有し、自動化はそこに投稿し、TitoDocs にはレコードについて作成されたドキュメントが保存されます。',
    new: '新規コネクタ',
    list: 'コネクタ',
    empty: 'コネクタはまだありません',
    emptyHelp: 'Slack チャネル、Microsoft Teams チャネル、または TitoDocs サーバーを追加してください。',
    howItWorks:
      'Webhook のアドレス、トークン、パスワードは暗号化され、再表示されることはありません。すべてのユーザーが、表示できるレコードを有効な Slack または Teams コネクタに共有し、それらの TitoDocs ドキュメントを作成できます。',
    form: 'コネクタ',
    newTitle: '新規コネクタ',
    editTitle: '「{name}」を編集',
    create: 'コネクタを作成',
    type: '種別',
    namePlaceholder: 'Slack の #sales',
    enabled: '有効',
    slackMode: '投稿方法',
    slackBot: 'Slack アプリ（ボットトークン）',
    slackWebhook: '受信 Webhook',
    botToken: 'ボットトークン',
    botTokenHelp:
      'chat:write スコープを持ち、チャネルに招待されている Slack アプリの Bot User OAuth Token（xoxb-…）。',
    channel: 'チャネル',
    channelHelp: 'チャネル名または ID（例：#sales、C0123456789）。',
    webhookUrl: 'Webhook の URL',
    slackWebhookHelp:
      'Slack アプリの「Incoming Webhooks」で取得します（https://hooks.slack.com/services/…）。常にそこで選択したチャネルに投稿されます。',
    teamsWebhookHelp:
      'チャネルの「ワークフロー › Webhook 要求を受信したらチャネルに投稿する」（または受信 Webhook）で取得します。',
    baseUrl: 'サーバーのアドレス',
    baseUrlHelp: 'TitoDocs サーバーのアドレス（例：https://docs.example.com）。',
    username: 'ユーザー名',
    usernameHelp: 'ドキュメントを作成して所有する TitoDocs アカウント。',
    linkAccess: 'リンクのアクセス権',
    linkAccessHelp: 'ドキュメントのリンクを開いたユーザーが TitoDocs で行えること。',
    access: {
      none: 'アカウントのみ（リンク共有なし）',
      view: '表示',
      comment: 'コメント',
      edit: '編集',
    },
    keepSecret: '保存済みの値を維持する場合は空欄のままにしてください。',
    created: '「{name}」を接続しました',
    saved: '「{name}」を保存しました',
    deleted: '「{name}」を削除しました',
    test: '「{name}」をテスト',
    testShort: 'テスト',
    edit: '「{name}」を編集',
    delete: '「{name}」を削除',
    deleteTitle: '「{name}」を削除しますか？',
    deleteMessage:
      'このコネクタに投稿する自動化は、別のコネクタを選択するまで失敗します。作成済みのドキュメントは TitoDocs に残ります。',
    disabled: '無効',
    failing: '前回の使用に失敗しました',
    lastUsed: '最終使用：{time}',
    neverUsed: '未使用',
  },

  share: {
    action: 'Slack または Teams に共有',
    title: '「{name}」を共有',
    connector: 'チャネル',
    note: 'メモ',
    notePlaceholder: 'チャネル向けのメモを追加（省略可）',
    send: '共有',
    shared: '「{connector}」に共有しました',
    help: 'レコードの名前、主要な項目、リンクを投稿します。titoForce でこのレコードを表示できるユーザーだけが開けます。',
  },

  docs: {
    action: 'TitoDocs でドキュメントを作成',
    title: 'TitoDocs ドキュメントを作成',
    connector: 'TitoDocs サーバー',
    help: 'レコードの名前を付けた空のドキュメントを作成し、コネクタの設定に従ってリンクを共有して、そのリンクをレコードにメモとして記録します。',
    create: 'ドキュメントを作成',
    created: 'TitoDocs にドキュメントを作成しました',
    open: 'ドキュメントを開く',
  },

  kindle: {
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Send to Kindle のメールアドレス',
    addressHelp:
      'Amazon の「コンテンツと端末の管理 › 設定 › パーソナル・ドキュメント設定」で確認できます。',
    approvedSender:
      'Amazon は承認済みの送信者からのドキュメントのみを受け付けます。titoForce でメールを送信するアドレスを「承認済みEメールアドレス一覧」に追加してください。',
    send: '送信',
    sent: '{address} に送信しました。数分後に Kindle に表示されます。',
  },

  apple: {
    vcard: '連絡先カードをダウンロード（vCard）',
    messages: '{phone} にメッセージを送信',
    facetime: 'FaceTime {phone}',
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    saveTo: '{name} を {provider} に保存',
    saved: '「{name}」を {provider} に保存しました',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: '未完了のタスク、商談、ケースの概要への非公開リンクです。Jarvis に URL のナレッジソースとして追加すると、Jarvis があなたの仕事に関する質問に回答できるようになります。Jarvis はリンクを追加した時点で読み込みます。更新するには再度追加してください。',
    create: 'リンクを作成',
    renew: '新しいリンク',
    renewTitle: '新しいリンクを作成しますか？',
    renewMessage: '現在のリンクは使用できなくなります。',
    turnOff: 'オフにする',
    turnOffTitle: 'Jarvis リンクをオフにしますか？',
    turnOffMessage:
      'リンクは使用できなくなります。Jarvis がすでに読み込んだ内容は、Jarvis で削除するまで Jarvis に残ります。',
    turnedOff: 'Jarvis リンクをオフにしました',
    on: 'オン',
    active: 'リンクは有効です。リンクは一度しか表示されません。紛失した場合は新しいリンクを作成してください。',
    copyNow: '今すぐコピーしてください。再表示されません。リンクを知っている人は誰でも概要を閲覧できます。',
  },

  titoMail: {
    preset: 'Open Mail（TitoMail）の設定を使用',
    presetHelp:
      'TLS が有効な Open Mail サーバー向けです（IMAPS はポート 993、送信はポート 465）。サーバー名が mail.<your domain> でない場合は変更してください。',
  },

  automation: {
    actionType: 'Slack または Teams に投稿',
    connector: 'チャネル',
    chooseConnector: 'コネクタを選択…',
    noConnectors: '先に「設定 › コネクタ」で Slack または Microsoft Teams のコネクタを追加してください。',
    text: 'メッセージ',
    textHelp: '最大 2,000 文字。{example} のようなテンプレートを使用できます。レコードへのリンクが追加されます。',
    problemConnector: '{item}：Slack または Microsoft Teams のコネクタを選択してください。',
    problemText: '{item}：メッセージを入力してください。',
    export: '「{name}」を Open-Workflows 用にエクスポート',
    exportHelp: '自動化を Open-Workflows のワークフロー（JSON）としてダウンロードします。Webhook のアドレスは含まれません。',
  },
} satisfies Translation['connectors'];
