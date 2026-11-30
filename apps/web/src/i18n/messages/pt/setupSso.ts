import type { Translation } from '../../index.ts';

export default {
  title: 'Logon único',
  subtitle:
    'Permita que as pessoas façam login pelo provedor de identidade da sua organização, usando OpenID Connect ou SAML 2.0. Na página de login, elas clicam em “Entrar com” seguido do nome do provedor. O endereço de email verificado pelo provedor de identidade precisa corresponder a um usuário ativo, a menos que o provedor crie usuários no primeiro login. O provedor de identidade cuida da autenticação multifator nesses logins. Não há suporte para logout único.',
  newProvider: 'Novo provedor',
  baseUrlHint: 'Os endereços dos provedores começam com {baseUrl}. Se as pessoas ou o provedor de identidade acessarem o titoForce por outro endereço, defina TITO_PUBLIC_URL no servidor.',
  edit: 'Editar {name}',
  delete: 'Excluir {name}',

  empty: {
    title: 'Nenhum provedor de logon único ainda',
    text: 'Conecte um provedor de identidade como Okta, Microsoft Entra ID ou Google Workspace.',
    action: 'Adicione seu primeiro provedor',
  },

  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'Para a maioria dos provedores de identidade, como Okta, Microsoft Entra ID, Google Workspace ou Auth0.',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'Para provedores de identidade que só oferecem SAML, como o AD FS.',
    },
  },

  urls: {
    redirect: 'URI de redirecionamento',
    acs: 'URL do ACS',
    entityId: 'ID da entidade',
    metadata: 'URL de metadados',
  },

  copy: {
    label: 'Copiar {label}',
    copied: 'Copiado para a área de transferência: {label}',
    failed: 'Não foi possível copiar. Selecione o texto e copie manualmente.',
  },

  fields: {
    id: 'ID',
    issuer: 'URL do emissor',
    clientId: 'ID do cliente',
    clientSecret: 'Segredo do cliente',
    scopes: 'Escopos',
    tokenAuth: 'Autenticação no ponto de extremidade de token',
    entryPoint: 'URL de logon único',
    idpIssuer: 'Emissor do provedor de identidade',
    cert: 'Certificado de assinatura',
    spEntityId: 'ID da entidade do provedor de serviços',
    emailAttribute: 'Atributo de email',
    nameAttribute: 'Atributo de nome',
    defaultRole: 'Função padrão',
    allowedDomains: 'Domínios de email permitidos',
  },

  tokenAuthMethods: {
    basic: 'Básica (client_secret_basic)',
    post: 'Corpo da solicitação POST (client_secret_post)',
  },

  form: {
    newTitle: 'Novo provedor de logon único',
    typeLocked: 'O tipo de um provedor não pode ser alterado.',
    nameHelp: 'Aparece na página de login como “Entrar com {name}”.',
    idHelp: 'Faz parte dos endereços abaixo. Não pode ser alterado depois.',
    idLocked: 'O ID de um provedor não pode ser alterado.',
    idInvalid: 'Use de 2 a 40 letras minúsculas, números e hifens, começando com uma letra.',
    idTaken: 'Já existe um provedor com este ID.',
    enabledHelp: 'Provedores desativados não aparecem na página de login e não podem ser usados para fazer login.',
    addresses: {
      title: 'Endereços a registrar',
      oidc: 'Adicione este URI de redirecionamento ao aplicativo que você registrar no provedor de identidade.',
      saml: 'Informe estes endereços ao provedor de identidade ou deixe que ele os leia na URL de metadados.',
    },
    oidc: {
      title: 'Configurações do OpenID Connect',
      issuerHelp: 'O endereço https:// do provedor de identidade, sem /.well-known/openid-configuration.',
      secretHelp: 'Defina TITO_SECRET_KEY no servidor para criptografar os segredos do cliente no banco de dados.',
      secretHelpPublic: 'Deixe em branco para um cliente público. Defina TITO_SECRET_KEY no servidor para criptografar os segredos do cliente no banco de dados.',
      secretStored: 'Armazenado (deixe em branco para mantê-lo)',
      removeSecret: 'Remover o segredo armazenado',
      scopesHelp: 'Separados por espaços. O escopo openid é sempre incluído.',
      tokenAuthHelp: 'Como o titoForce envia o segredo do cliente ao provedor de identidade.',
    },
    saml: {
      title: 'Configurações do SAML 2.0',
      entryPointHelp: 'O endereço https:// que recebe as solicitações de login (associação HTTP-Redirect).',
      idpIssuerHelp: 'O ID da entidade do provedor de identidade. Deixe em branco para não verificar o emissor.',
      certHelp: 'O certificado de assinatura do provedor de identidade, no formato PEM.',
      spEntityIdHelp: 'Deixe em branco para usar a URL de metadados.',
      emailAttributeHelp: 'Deixe em branco quando o NameID for o endereço de email.',
      nameAttributeHelp: 'Deixe em branco para usar um atributo comum, como displayName.',
    },
    access: {
      title: 'Quem pode fazer login',
      jit: 'Criar usuários no primeiro login',
      jitOn: 'Pessoas cujo endereço de email ainda não corresponde a nenhum usuário recebem um novo usuário com a função padrão.',
      jitOff: 'Somente usuários existentes e ativos podem fazer login. O endereço de email deles precisa corresponder ao do provedor de identidade.',
      defaultRoleHelp: 'A função que os novos usuários recebem. Funções com acesso à Configuração não podem ser usadas.',
      chooseRole: 'Escolha uma função…',
      allowedDomainsHelp: 'Um por linha ou separados por vírgulas. Deixe em branco para permitir qualquer domínio.',
    },
    problems: {
      name: 'Insira um nome.',
      id: 'Insira um ID.',
      fixId: 'Corrija o ID.',
      issuer: 'Insira a URL do emissor.',
      clientId: 'Insira o ID do cliente.',
      entryPoint: 'Insira a URL de logon único.',
      cert: 'Cole o certificado de assinatura.',
      defaultRole: 'Escolha a função padrão.',
    },
  },

  card: {
    enabledLabel: '{name}: ativado',
    register: 'Registro no provedor de identidade',
    secretStored: 'Armazenado',
    secretNone: 'Nenhum',
    issuerNotChecked: 'Não verificado',
    newUsers: 'Novos usuários',
    createsUsers: 'Cria usuários com a função {role}',
    existingOnly: 'Somente usuários existentes podem fazer login',
    anyDomain: 'Qualquer domínio',
    noRole: 'nenhuma',
  },

  toasts: {
    added: 'Provedor {name} adicionado',
    saved: 'Provedor {name} salvo',
    deleted: 'Provedor {name} excluído',
    enabled: 'Provedor {name} ativado',
    disabled: 'Provedor {name} desativado',
  },

  deleteDialog: {
    title: 'Excluir {name}?',
    message: 'As pessoas não poderão mais fazer login com {name}. Os usuários delas são mantidos, mas quem não tiver senha não poderá fazer login até receber uma.',
    confirm: 'Excluir provedor',
  },
} satisfies Translation['setupSso'];
