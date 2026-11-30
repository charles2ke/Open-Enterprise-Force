import type { Translation } from '../../index.ts';

export default {
  title: 'シングルサインオン',
  subtitle:
    '組織の ID プロバイダーを使って、OpenID Connect または SAML 2.0 でログインできるようにします。ログインページでは、「Oktaでログイン」のようにプロバイダー名の付いたボタンをクリックします。ID プロバイダーで確認済みのメールアドレスが有効なユーザーと一致している必要があります（初回ログイン時にユーザーを作成するプロバイダーを除く）。これらのログインの多要素認証は ID プロバイダーが行います。シングルログアウトには対応していません。',
  newProvider: '新規プロバイダー',
  baseUrlHint: 'プロバイダーのアドレスは {baseUrl} で始まります。ユーザーや ID プロバイダーが別のアドレスで titoForce にアクセスする場合は、サーバーで TITO_PUBLIC_URL を設定してください。',
  edit: '{name}を編集',
  delete: '{name}を削除',

  empty: {
    title: 'シングルサインオンプロバイダーはまだありません',
    text: 'Okta、Microsoft Entra ID、Google Workspace などの ID プロバイダーを接続してください。',
    action: '最初のプロバイダーを追加',
  },

  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'Okta、Microsoft Entra ID、Google Workspace、Auth0 など、ほとんどの ID プロバイダー向けです。',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'AD FS など、SAML のみに対応した ID プロバイダー向けです。',
    },
  },

  urls: {
    redirect: 'リダイレクト URI',
    acs: 'ACS URL',
    entityId: 'エンティティ ID',
    metadata: 'メタデータ URL',
  },

  copy: {
    label: '{label}をコピー',
    copied: '{label}をコピーしました',
    failed: 'コピーできませんでした。テキストを選択して手動でコピーしてください。',
  },

  fields: {
    id: 'ID',
    issuer: '発行者 URL',
    clientId: 'クライアント ID',
    clientSecret: 'クライアントシークレット',
    scopes: 'スコープ',
    tokenAuth: 'トークンエンドポイントでの認証',
    entryPoint: 'シングルサインオン URL',
    idpIssuer: 'ID プロバイダーの発行者',
    cert: '署名証明書',
    spEntityId: 'サービスプロバイダーのエンティティ ID',
    emailAttribute: 'メールアドレスの属性',
    nameAttribute: '名前の属性',
    defaultRole: 'デフォルトのロール',
    allowedDomains: '許可するメールドメイン',
  },

  tokenAuthMethods: {
    basic: 'Basic 認証（client_secret_basic）',
    post: 'POST リクエストの本文（client_secret_post）',
  },

  form: {
    newTitle: '新規シングルサインオンプロバイダー',
    typeLocked: 'プロバイダーの種別は変更できません。',
    nameHelp: 'ログインページに「{name}でログイン」と表示されます。',
    idHelp: '下のアドレスの一部になります。後から変更することはできません。',
    idLocked: 'プロバイダーの ID は変更できません。',
    idInvalid: '英小文字で始まる 2～40 文字の英小文字、数字、ハイフンを使用してください。',
    idTaken: 'この ID のプロバイダーはすでに存在します。',
    enabledHelp: '無効なプロバイダーはログインページに表示されず、ログインにも使用できません。',
    addresses: {
      title: '登録するアドレス',
      oidc: 'ID プロバイダーに登録するアプリケーションに、このリダイレクト URI を追加してください。',
      saml: 'これらのアドレスを ID プロバイダーに設定するか、メタデータ URL から読み込ませてください。',
    },
    oidc: {
      title: 'OpenID Connect の設定',
      issuerHelp: 'ID プロバイダーの https:// で始まるアドレスです（/.well-known/openid-configuration は含めません）。',
      secretHelp: 'データベース内のクライアントシークレットを暗号化するには、サーバーで TITO_SECRET_KEY を設定してください。',
      secretHelpPublic: 'パブリッククライアントの場合は空欄のままにしてください。データベース内のクライアントシークレットを暗号化するには、サーバーで TITO_SECRET_KEY を設定してください。',
      secretStored: '保存済み（変更しない場合は空欄のまま）',
      removeSecret: '保存済みのシークレットを削除',
      scopesHelp: 'スペースで区切ります。openid は常に含まれます。',
      tokenAuthHelp: 'titoForce がクライアントシークレットを ID プロバイダーに送信する方法です。',
    },
    saml: {
      title: 'SAML 2.0 の設定',
      entryPointHelp: 'ログイン要求を受け付ける https:// で始まるアドレスです（HTTP-Redirect バインディング）。',
      idpIssuerHelp: 'ID プロバイダーのエンティティ ID です。空欄の場合、発行者は確認されません。',
      certHelp: 'ID プロバイダーの署名証明書（PEM 形式）です。',
      spEntityIdHelp: '空欄の場合はメタデータ URL が使用されます。',
      emailAttributeHelp: 'NameID がメールアドレスの場合は空欄のままにしてください。',
      nameAttributeHelp: '空欄の場合は displayName などの一般的な属性が使用されます。',
    },
    access: {
      title: 'ログインできるユーザー',
      jit: '初回ログイン時にユーザーを作成',
      jitOn: 'メールアドレスがまだどのユーザーとも一致しない人には、デフォルトのロールで新しいユーザーが作成されます。',
      jitOff: 'ログインできるのは既存の有効なユーザーのみです。メールアドレスが ID プロバイダーのものと一致している必要があります。',
      defaultRoleHelp: '新しいユーザーに割り当てるロールです。設定へのアクセス権を持つロールは使用できません。',
      chooseRole: 'ロールを選択…',
      allowedDomainsHelp: '1 行に 1 つ、またはカンマ区切りで入力します。空欄の場合はすべてのドメインが許可されます。',
    },
    problems: {
      name: '名前を入力してください。',
      id: 'ID を入力してください。',
      fixId: 'ID を修正してください。',
      issuer: '発行者 URL を入力してください。',
      clientId: 'クライアント ID を入力してください。',
      entryPoint: 'シングルサインオン URL を入力してください。',
      cert: '署名証明書を貼り付けてください。',
      defaultRole: 'デフォルトのロールを選択してください。',
    },
  },

  card: {
    enabledLabel: '{name}を有効化',
    register: 'ID プロバイダーへの登録',
    secretStored: '保存済み',
    secretNone: 'なし',
    issuerNotChecked: '確認しない',
    newUsers: '新しいユーザー',
    createsUsers: 'ロール「{role}」でユーザーを作成',
    existingOnly: '既存のユーザーのみログイン可能',
    anyDomain: 'すべてのドメイン',
    noRole: 'なし',
  },

  toasts: {
    added: '{name}を追加しました',
    saved: '{name}を保存しました',
    deleted: '{name}を削除しました',
    enabled: '{name}を有効化しました',
    disabled: '{name}を無効化しました',
  },

  deleteDialog: {
    title: '{name}を削除しますか？',
    message: '{name}でログインできなくなります。ユーザーは残りますが、パスワードを持たない人はパスワードが設定されるまでログインできません。',
    confirm: 'プロバイダーを削除',
  },
} satisfies Translation['setupSso'];
