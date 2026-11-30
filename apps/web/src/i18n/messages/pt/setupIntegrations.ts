import type { Translation } from '../../index.ts';

export default {
  title: 'Integrações',
  subtitle: 'E-mail, calendários, ligações e arquivos. Os provedores são configurados com variáveis de ambiente do servidor.',
  intro: 'Cada pessoa conecta as próprias caixas de correio e calendários, adiciona o número de telefone e obtém um link de calendário em {link}.',
  settingsLink: 'Minhas configurações',
  setWith: 'Definido com',
  configured: 'Configurado',
  notConfigured: 'Não configurado',

  server: {
    title: 'Servidor',
    secretKeySet: 'Chave secreta definida',
    noSecretKey: 'Sem chave secreta',
    publicAddress: 'Endereço público',
    publicAddressHelp:
      'O login com Google e Microsoft, os links de calendário e os webhooks do Twilio usam este endereço, então ele precisa ser o endereço pelo qual as pessoas e os provedores acessam o titoForce.',
    noSecretKeyWarning:
      'As senhas e os tokens das contas conectadas são criptografados com uma chave armazenada no banco de dados. Defina uma chave secreta para que uma cópia do banco de dados, por si só, não os exponha. Em produção, não é possível conectar contas até que ela seja definida.',
  },

  relay: {
    title: 'Retransmissão de e-mail',
    on: 'Pessoas sem uma caixa de correio conectada enviam de {from}, e as respostas vão para o próprio endereço delas.',
    off: 'Sem retransmissão, somente quem conecta uma caixa de correio pode enviar e-mails pelo titoForce. Todos ainda podem registrar e-mails.',
  },

  sync: {
    title: 'Sincronização e arquivos',
    interval: {
      one: 'As contas conectadas são sincronizadas a cada minuto. Cada arquivo pode ter até {size}.',
      other: 'As contas conectadas são sincronizadas a cada {count} minutos. Cada arquivo pode ter até {size}.',
    },
    manual: 'A sincronização automática está desativada; as pessoas sincronizam as contas manualmente. Cada arquivo pode ter até {size}.',
  },

  google: {
    help: 'Gmail e Google Agenda. No Google Cloud, ative a Gmail API e a Google Calendar API e crie um cliente OAuth do tipo “Aplicativo da Web” com este URI de redirecionamento:',
    redirect: 'URI de redirecionamento do Google',
    verification:
      'O titoForce pede para ler o Gmail, o que o Google considera um escopo restrito: a menos que o app OAuth seja interno ao seu Google Workspace, o Google precisa verificá-lo antes que outras pessoas possam se conectar.',
  },

  microsoft: {
    help: 'E-mail e calendário do Outlook pelo Microsoft Graph. Registre um aplicativo no Microsoft Entra ID com um segredo do cliente e este URI de redirecionamento da Web:',
    redirect: 'URI de redirecionamento da Microsoft',
    permissions:
      'Permissões delegadas: User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite e offline_access. A menos que TITO_MICROSOFT_TENANT esteja definido com o ID do seu locatário, o aplicativo deve aceitar contas em qualquer diretório organizacional.',
  },

  twilio: {
    title: 'Ligações com Twilio',
    on: 'As ligações saem de {number}. O clique para ligar chama primeiro o telefone da própria pessoa; quando ela pressiona 1, o Twilio conecta o cliente. As ligações para o número tocam para o proprietário do registro de quem liga; as de desconhecidos, e as destinadas a proprietários sem número de telefone, vão para o primeiro administrador.',
    off: 'Clique para ligar e registro de ligações recebidas. Sem o Twilio, as pessoas registram as ligações manualmente.',
    webhook: 'Webhook “A call comes in” do número (HTTP POST)',
    webhookLabel: 'Webhook de voz do Twilio',
    signature: 'O titoForce define por conta própria os callbacks de status de cada ligação. As solicitações são verificadas com a assinatura do Twilio, que abrange o endereço público.',
  },

  accounts: {
    title: 'Contas conectadas',
    empty: 'Ninguém conectou uma caixa de correio ou um calendário ainda.',
    table: 'Contas conectadas por provedor',
    provider: 'Provedor',
    accounts: 'Contas',
    failing: 'Com erros de sincronização',
  },
} satisfies Translation['setupIntegrations'];
