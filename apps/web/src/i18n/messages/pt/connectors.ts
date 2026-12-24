import type { Translation } from '../../index.ts';

export default {
  nav: 'Conectores',
  kind: {
    slack: 'Slack',
    teams: 'Microsoft Teams',
    tito_docs: 'TitoDocs',
  },

  setup: {
    title: 'Conectores',
    subtitle:
      'Conecte o Slack, o Microsoft Teams e o TitoDocs para toda a organização. As pessoas compartilham registros neles, as automações publicam neles e o TitoDocs guarda os documentos escritos sobre os registros.',
    new: 'Novo conector',
    list: 'Conectores',
    empty: 'Nenhum conector ainda',
    emptyHelp: 'Adicione um canal do Slack, um canal do Microsoft Teams ou um servidor do TitoDocs.',
    howItWorks:
      'Endereços de webhook, tokens e senhas são criptografados e nunca mais exibidos. Todos podem compartilhar os registros que conseguem ver em um conector do Slack ou do Teams ativado e criar documentos do TitoDocs sobre eles.',
    form: 'Conector',
    newTitle: 'Novo conector',
    editTitle: 'Editar {name}',
    create: 'Criar conector',
    type: 'Tipo',
    namePlaceholder: '#sales no Slack',
    enabled: 'Ativado',
    slackMode: 'Como publicar',
    slackBot: 'App do Slack (token de bot)',
    slackWebhook: 'Webhook de entrada',
    botToken: 'Token de bot',
    botTokenHelp:
      'O Bot User OAuth Token (xoxb-…) de um app do Slack com o escopo chat:write, convidado para o canal.',
    channel: 'Canal',
    channelHelp: 'Nome ou ID do canal, por exemplo, #sales ou C0123456789.',
    webhookUrl: 'URL do webhook',
    slackWebhookHelp:
      'No seu app do Slack › Incoming Webhooks (https://hooks.slack.com/services/…). Ele sempre publica no canal escolhido lá.',
    teamsWebhookHelp:
      'Em Fluxos de trabalho do canal › “Publicar em um canal quando uma solicitação de webhook for recebida” (ou um webhook de entrada).',
    baseUrl: 'Endereço do servidor',
    baseUrlHelp: 'O endereço do seu servidor do TitoDocs, por exemplo, https://docs.example.com.',
    username: 'Nome de usuário',
    usernameHelp: 'A conta do TitoDocs que cria os documentos e é proprietária deles.',
    linkAccess: 'Acesso por link',
    linkAccessHelp: 'O que as pessoas que abrem o link de um documento podem fazer no TitoDocs.',
    access: {
      none: 'Somente a conta (sem compartilhamento por link)',
      view: 'Visualizar',
      comment: 'Comentar',
      edit: 'Editar',
    },
    keepSecret: 'Deixe em branco para manter o valor salvo.',
    created: '{name} conectado',
    saved: '{name} salvo',
    deleted: '{name} excluído',
    test: 'Testar {name}',
    testShort: 'Testar',
    edit: 'Editar {name}',
    delete: 'Excluir {name}',
    deleteTitle: 'Excluir {name}?',
    deleteMessage:
      'As automações que publicam nele vão falhar até que outro conector seja escolhido. Os documentos já criados permanecem no TitoDocs.',
    disabled: 'Desativado',
    failing: 'O último uso falhou',
    lastUsed: 'Último uso: {time}',
    neverUsed: 'Ainda não usado',
  },

  share: {
    action: 'Compartilhar no Slack ou no Teams',
    title: 'Compartilhar {name}',
    connector: 'Canal',
    note: 'Nota',
    notePlaceholder: 'Adicione uma nota para o canal (opcional)',
    send: 'Compartilhar',
    shared: 'Compartilhado em {connector}',
    help: 'Publica o nome do registro, os campos principais e um link. Somente as pessoas que podem ver o registro no titoForce conseguem abri-lo.',
  },

  docs: {
    action: 'Criar documento no TitoDocs',
    title: 'Criar um documento do TitoDocs',
    connector: 'Servidor do TitoDocs',
    help: 'Cria um documento vazio com o nome do registro, compartilha o link conforme configurado para o conector e registra o link como nota no registro.',
    create: 'Criar documento',
    created: 'Documento criado no TitoDocs',
    open: 'Abrir documento',
  },

  kindle: {
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Seu endereço do Send to Kindle',
    addressHelp:
      'Encontre-o na Amazon em Gerenciar seu conteúdo e dispositivos › Preferências › Configurações de documentos pessoais.',
    approvedSender:
      'A Amazon só aceita documentos de remetentes aprovados: adicione o endereço que você usa para enviar e-mails no titoForce à sua lista de e-mails aprovados para documentos pessoais.',
    send: 'Enviar',
    sent: 'Enviado para {address}. Ele aparecerá no seu Kindle em alguns minutos.',
  },

  apple: {
    vcard: 'Baixar cartão de contato (vCard)',
    messages: 'Enviar mensagem para {phone}',
    facetime: 'FaceTime {phone}',
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    saveTo: 'Salvar {name} no {provider}',
    saved: '“{name}” salvo no {provider}',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: 'Um link privado para um resumo das suas tarefas, oportunidades e casos em aberto. Adicione-o ao Jarvis como fonte de conhecimento do tipo URL para que o Jarvis possa responder a perguntas sobre o seu trabalho. O Jarvis lê o link quando ele é adicionado: adicione-o novamente para atualizar.',
    create: 'Criar link',
    renew: 'Novo link',
    renewTitle: 'Criar um novo link?',
    renewMessage: 'O link atual deixará de funcionar.',
    turnOff: 'Desativar',
    turnOffTitle: 'Desativar o link do Jarvis?',
    turnOffMessage:
      'O link deixará de funcionar. O que o Jarvis já leu permanece no Jarvis até você removê-lo lá.',
    turnedOff: 'Link do Jarvis desativado',
    on: 'Ativado',
    active: 'Seu link está ativo. Ele é exibido apenas uma vez: crie um novo link se o tiver perdido.',
    copyNow: 'Copie-o agora: ele não será exibido novamente. Qualquer pessoa com o link pode ler o resumo.',
  },

  titoMail: {
    preset: 'Usar as configurações do Open Mail (TitoMail)',
    presetHelp:
      'Para um servidor Open Mail com TLS ativado (IMAPS na porta 993, envio na porta 465). Altere o nome do servidor se ele não for mail.<your domain>.',
  },

  automation: {
    actionType: 'Publicar no Slack ou no Teams',
    connector: 'Canal',
    chooseConnector: 'Escolha um conector…',
    noConnectors: 'Primeiro adicione um conector do Slack ou do Microsoft Teams em Configuração › Conectores.',
    text: 'Mensagem',
    textHelp: 'Até 2.000 caracteres; use modelos como {example}. Um link para o registro é adicionado.',
    problemConnector: '{item}: escolha um conector do Slack ou do Microsoft Teams.',
    problemText: '{item}: insira a mensagem.',
    export: 'Exportar {name} para o Open-Workflows',
    exportHelp: 'Baixa a automação como um fluxo de trabalho do Open-Workflows (JSON). Os endereços de webhook são omitidos.',
  },
} satisfies Translation['connectors'];
