import type { Translation } from '../../index.ts';

export default {
  nav: 'Connectors',
  kind: {
    slack: 'Slack',
    teams: 'Microsoft Teams',
    tito_docs: 'TitoDocs',
  },

  setup: {
    title: 'Connectors',
    subtitle:
      'Verbinden Sie Slack, Microsoft Teams und TitoDocs für die gesamte Organisation. Benutzer teilen Datensätze dorthin, Automatisierungen posten dorthin, und TitoDocs enthält Dokumente, die zu Datensätzen geschrieben werden.',
    new: 'Neuer Connector',
    list: 'Connectors',
    empty: 'Noch keine Connectors',
    emptyHelp: 'Fügen Sie einen Slack-Kanal, einen Microsoft Teams-Kanal oder einen TitoDocs-Server hinzu.',
    howItWorks:
      'Webhook-Adressen, Tokens und Passwörter werden verschlüsselt und nie wieder angezeigt. Jeder kann Datensätze, die er sehen darf, an einen aktivierten Slack- oder Teams-Connector teilen und TitoDocs-Dokumente dazu erstellen.',
    form: 'Connector',
    newTitle: 'Neuer Connector',
    editTitle: '{name} bearbeiten',
    create: 'Connector erstellen',
    type: 'Typ',
    namePlaceholder: '#sales in Slack',
    enabled: 'Aktiviert',
    slackMode: 'Art des Postens',
    slackBot: 'Slack-App (Bot-Token)',
    slackWebhook: 'Eingehender Webhook',
    botToken: 'Bot-Token',
    botTokenHelp:
      'Das Bot User OAuth Token (xoxb-…) einer Slack-App mit dem Scope chat:write, die in den Kanal eingeladen wurde.',
    channel: 'Kanal',
    channelHelp: 'Kanalname oder ID, z. B. #sales oder C0123456789.',
    webhookUrl: 'Webhook-URL',
    slackWebhookHelp:
      'Aus Ihrer Slack-App › Incoming Webhooks (https://hooks.slack.com/services/…). Es wird immer in den dort gewählten Kanal gepostet.',
    teamsWebhookHelp:
      'Aus den Workflows des Kanals › „Bei Empfang einer Webhookanforderung in einem Kanal posten“ (oder einem eingehenden Webhook).',
    baseUrl: 'Serveradresse',
    baseUrlHelp: 'Die Adresse Ihres TitoDocs-Servers, z. B. https://docs.example.com.',
    username: 'Benutzername',
    usernameHelp: 'Das TitoDocs-Konto, das die Dokumente erstellt und besitzt.',
    linkAccess: 'Linkzugriff',
    linkAccessHelp: 'Was Personen, die den Link eines Dokuments öffnen, in TitoDocs tun dürfen.',
    access: {
      none: 'Nur das Konto (keine Linkfreigabe)',
      view: 'Ansehen',
      comment: 'Kommentieren',
      edit: 'Bearbeiten',
    },
    keepSecret: 'Leer lassen, um den gespeicherten Wert beizubehalten.',
    created: '{name} verbunden',
    saved: '{name} gespeichert',
    deleted: '{name} gelöscht',
    test: '{name} testen',
    testShort: 'Testen',
    edit: '{name} bearbeiten',
    delete: '{name} löschen',
    deleteTitle: '{name} löschen?',
    deleteMessage:
      'Automatisierungen, die dorthin posten, schlagen fehl, bis ein anderer Connector gewählt wird. Bereits erstellte Dokumente bleiben in TitoDocs.',
    disabled: 'Deaktiviert',
    failing: 'Letzte Verwendung fehlgeschlagen',
    lastUsed: 'Zuletzt verwendet {time}',
    neverUsed: 'Noch nicht verwendet',
  },

  share: {
    action: 'In Slack oder Teams teilen',
    title: '{name} teilen',
    connector: 'Kanal',
    note: 'Notiz',
    notePlaceholder: 'Notiz für den Kanal hinzufügen (optional)',
    send: 'Teilen',
    shared: 'In {connector} geteilt',
    help: 'Postet den Namen des Datensatzes, wichtige Felder und einen Link. Nur Personen, die den Datensatz in titoForce sehen dürfen, können ihn öffnen.',
  },

  docs: {
    action: 'Dokument in TitoDocs erstellen',
    title: 'TitoDocs-Dokument erstellen',
    connector: 'TitoDocs-Server',
    help: 'Erstellt ein leeres Dokument mit dem Namen des Datensatzes, teilt seinen Link so, wie es für den Connector eingerichtet ist, und protokolliert den Link als Notiz im Datensatz.',
    create: 'Dokument erstellen',
    created: 'Dokument in TitoDocs erstellt',
    open: 'Dokument öffnen',
  },

  kindle: {
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Ihre Send to Kindle-Adresse',
    addressHelp:
      'Sie finden sie bei Amazon unter Inhalte und Geräte verwalten › Einstellungen › Einstellungen für persönliche Dokumente.',
    approvedSender:
      'Amazon akzeptiert nur Dokumente von genehmigten Absendern: Fügen Sie die Adresse, von der Sie in titoForce E-Mails senden, zur Liste genehmigter E-Mail-Adressen für persönliche Dokumente hinzu.',
    send: 'Senden',
    sent: 'An {address} gesendet. Es erscheint in wenigen Minuten auf Ihrem Kindle.',
  },

  apple: {
    vcard: 'Kontaktkarte herunterladen (vCard)',
    messages: 'Nachricht an {phone}',
    facetime: 'FaceTime {phone}',
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    saveTo: '{name} in {provider} speichern',
    saved: '„{name}“ in {provider} gespeichert',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: 'Ein privater Link zu einer Übersicht Ihrer offenen Aufgaben, Deals und Kundenvorgänge. Fügen Sie ihn in Jarvis als URL-Wissensquelle hinzu, damit Jarvis Fragen zu Ihrer Arbeit beantworten kann. Jarvis liest den Link beim Hinzufügen: Fügen Sie ihn erneut hinzu, um ihn zu aktualisieren.',
    create: 'Link erstellen',
    renew: 'Neuer Link',
    renewTitle: 'Neuen Link erstellen?',
    renewMessage: 'Der aktuelle Link funktioniert dann nicht mehr.',
    turnOff: 'Deaktivieren',
    turnOffTitle: 'Jarvis-Link deaktivieren?',
    turnOffMessage:
      'Der Link funktioniert nicht mehr. Was Jarvis bereits gelesen hat, bleibt in Jarvis, bis Sie es dort entfernen.',
    turnedOff: 'Jarvis-Link deaktiviert',
    on: 'Aktiv',
    active: 'Ihr Link ist aktiv. Er wird nur einmal angezeigt: Erstellen Sie einen neuen Link, falls Sie ihn verloren haben.',
    copyNow: 'Kopieren Sie ihn jetzt: Er wird nicht erneut angezeigt. Jeder mit dem Link kann die Übersicht lesen.',
  },

  titoMail: {
    preset: 'Einstellungen von Open Mail (TitoMail) verwenden',
    presetHelp:
      'Für einen Open Mail-Server mit aktiviertem TLS (IMAPS auf Port 993, Submissions auf Port 465). Ändern Sie den Servernamen, falls er nicht mail.<your domain> lautet.',
  },

  automation: {
    actionType: 'In Slack oder Teams posten',
    connector: 'Kanal',
    chooseConnector: 'Connector wählen …',
    noConnectors: 'Fügen Sie zuerst unter Setup › Connectors einen Slack- oder Microsoft Teams-Connector hinzu.',
    text: 'Nachricht',
    textHelp: 'Bis zu 2.000 Zeichen; verwenden Sie Vorlagen wie {example}. Ein Link zum Datensatz wird hinzugefügt.',
    problemConnector: '{item}: Wählen Sie einen Slack- oder Microsoft Teams-Connector.',
    problemText: '{item}: Geben Sie die Nachricht ein.',
    export: '{name} für Open-Workflows exportieren',
    exportHelp: 'Lädt die Automatisierung als Open-Workflows-Workflow (JSON) herunter. Webhook-Adressen werden weggelassen.',
  },
} satisfies Translation['connectors'];
