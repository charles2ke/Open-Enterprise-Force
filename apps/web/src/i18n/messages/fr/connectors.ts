import type { Translation } from '../../index.ts';

export default {
  nav: 'Connecteurs',
  kind: {
    slack: 'Slack',
    teams: 'Microsoft Teams',
    tito_docs: 'TitoDocs',
  },

  setup: {
    title: 'Connecteurs',
    subtitle:
      'Connectez Slack, Microsoft Teams et TitoDocs pour toute l’organisation. Les utilisateurs y partagent des enregistrements, les automatisations y publient, et TitoDocs conserve les documents rédigés à propos des enregistrements.',
    new: 'Nouveau connecteur',
    list: 'Connecteurs',
    empty: 'Aucun connecteur pour le moment',
    emptyHelp: 'Ajoutez un canal Slack, un canal Microsoft Teams ou un serveur TitoDocs.',
    howItWorks:
      'Les adresses de webhook, les jetons et les mots de passe sont chiffrés et ne sont plus jamais affichés. Chacun peut partager les enregistrements qu’il peut voir vers un connecteur Slack ou Teams activé, et créer des documents TitoDocs à leur sujet.',
    form: 'Connecteur',
    newTitle: 'Nouveau connecteur',
    editTitle: 'Modifier {name}',
    create: 'Créer le connecteur',
    type: 'Type',
    namePlaceholder: '#sales sur Slack',
    enabled: 'Activé',
    slackMode: 'Mode de publication',
    slackBot: 'Application Slack (jeton de bot)',
    slackWebhook: 'Webhook entrant',
    botToken: 'Jeton de bot',
    botTokenHelp:
      'Le Bot User OAuth Token (xoxb-…) d’une application Slack disposant de la portée chat:write, invitée dans le canal.',
    channel: 'Canal',
    channelHelp: 'Nom ou ID du canal, par ex. #sales ou C0123456789.',
    webhookUrl: 'URL du webhook',
    slackWebhookHelp:
      'Depuis votre application Slack › Incoming Webhooks (https://hooks.slack.com/services/…). Il publie toujours dans le canal choisi à cet endroit.',
    teamsWebhookHelp:
      'Depuis Workflows du canal › « Publier dans un canal lors de la réception d’une requête webhook » (ou un webhook entrant).',
    baseUrl: 'Adresse du serveur',
    baseUrlHelp: 'L’adresse de votre serveur TitoDocs, par ex. https://docs.example.com.',
    username: 'Nom d’utilisateur',
    usernameHelp: 'Le compte TitoDocs qui crée les documents et en est propriétaire.',
    linkAccess: 'Accès par lien',
    linkAccessHelp: 'Ce que les personnes qui ouvrent le lien d’un document peuvent faire dans TitoDocs.',
    access: {
      none: 'Le compte uniquement (pas de partage par lien)',
      view: 'Afficher',
      comment: 'Commenter',
      edit: 'Modifier',
    },
    keepSecret: 'Laissez vide pour conserver la valeur enregistrée.',
    created: '{name} connecté',
    saved: '{name} enregistré',
    deleted: '{name} supprimé',
    test: 'Tester {name}',
    testShort: 'Tester',
    edit: 'Modifier {name}',
    delete: 'Supprimer {name}',
    deleteTitle: 'Supprimer {name} ?',
    deleteMessage:
      'Les automatisations qui y publient échoueront tant qu’un autre connecteur n’aura pas été choisi. Les documents déjà créés restent dans TitoDocs.',
    disabled: 'Désactivé',
    failing: 'La dernière utilisation a échoué',
    lastUsed: 'Dernière utilisation {time}',
    neverUsed: 'Pas encore utilisé',
  },

  share: {
    action: 'Partager sur Slack ou Teams',
    title: 'Partager {name}',
    connector: 'Canal',
    note: 'Note',
    notePlaceholder: 'Ajoutez une note pour le canal (facultatif)',
    send: 'Partager',
    shared: 'Partagé sur {connector}',
    help: 'Publie le nom de l’enregistrement, ses champs clés et un lien. Seules les personnes qui peuvent voir l’enregistrement dans titoForce peuvent l’ouvrir.',
  },

  docs: {
    action: 'Créer un document dans TitoDocs',
    title: 'Créer un document TitoDocs',
    connector: 'Serveur TitoDocs',
    help: 'Crée un document vide portant le nom de l’enregistrement, partage son lien selon la configuration du connecteur et consigne le lien sous forme de note sur l’enregistrement.',
    create: 'Créer le document',
    created: 'Document créé dans TitoDocs',
    open: 'Ouvrir le document',
  },

  kindle: {
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Votre adresse Send to Kindle',
    addressHelp:
      'Vous la trouverez sur Amazon sous Gérer votre contenu et vos appareils › Préférences › Paramètres des documents personnels.',
    approvedSender:
      'Amazon n’accepte que les documents d’expéditeurs approuvés : ajoutez l’adresse depuis laquelle vous envoyez des e-mails dans titoForce à votre liste d’adresses e-mail approuvées pour les documents personnels.',
    send: 'Envoyer',
    sent: 'Envoyé à {address}. Il apparaîtra sur votre Kindle dans quelques minutes.',
  },

  apple: {
    vcard: 'Télécharger la fiche de contact (vCard)',
    messages: 'Envoyer un message à {phone}',
    facetime: 'FaceTime {phone}',
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    saveTo: 'Enregistrer {name} dans {provider}',
    saved: '« {name} » enregistré dans {provider}',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: 'Un lien privé vers une synthèse de vos tâches, opportunités et requêtes en cours. Ajoutez-le à Jarvis comme source de connaissances de type URL pour que Jarvis puisse répondre aux questions sur votre travail. Jarvis lit le lien au moment de l’ajout : ajoutez-le de nouveau pour l’actualiser.',
    create: 'Créer un lien',
    renew: 'Nouveau lien',
    renewTitle: 'Créer un nouveau lien ?',
    renewMessage: 'Le lien actuel cessera de fonctionner.',
    turnOff: 'Désactiver',
    turnOffTitle: 'Désactiver le lien Jarvis ?',
    turnOffMessage:
      'Le lien cessera de fonctionner. Ce que Jarvis a déjà lu reste dans Jarvis jusqu’à ce que vous l’y supprimiez.',
    turnedOff: 'Lien Jarvis désactivé',
    on: 'Activé',
    active: 'Votre lien est actif. Il n’est affiché qu’une seule fois : créez un nouveau lien si vous l’avez perdu.',
    copyNow: 'Copiez-le maintenant : il ne sera plus affiché. Toute personne disposant du lien peut lire la synthèse.',
  },

  titoMail: {
    preset: 'Utiliser les paramètres Open Mail (TitoMail)',
    presetHelp:
      'Pour un serveur Open Mail avec TLS activé (IMAPS sur le port 993, soumission sur le port 465). Modifiez le nom du serveur s’il ne s’agit pas de mail.<your domain>.',
  },

  automation: {
    actionType: 'Publier sur Slack ou Teams',
    connector: 'Canal',
    chooseConnector: 'Choisissez un connecteur…',
    noConnectors: 'Ajoutez d’abord un connecteur Slack ou Microsoft Teams dans Configuration › Connecteurs.',
    text: 'Message',
    textHelp: 'Jusqu’à 2 000 caractères ; utilisez des modèles comme {example}. Un lien vers l’enregistrement est ajouté.',
    problemConnector: '{item} : choisissez un connecteur Slack ou Microsoft Teams.',
    problemText: '{item} : saisissez le message.',
    export: 'Exporter {name} pour Open-Workflows',
    exportHelp: 'Télécharge l’automatisation sous forme de workflow Open-Workflows (JSON). Les adresses de webhook sont omises.',
  },
} satisfies Translation['connectors'];
