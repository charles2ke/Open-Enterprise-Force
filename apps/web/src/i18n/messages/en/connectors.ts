/** Connectors (Slack, Microsoft Teams, TitoDocs) and the other app integrations: Kindle, Apple, Drive/OneDrive, Jarvis, Open Mail, Open-Workflows. */
export default {
  /** Setup navigation entry. */
  nav: 'Connectors',
  /** Product names; usually not translated. */
  kind: {
    slack: 'Slack',
    teams: 'Microsoft Teams',
    tito_docs: 'TitoDocs',
  },

  setup: {
    title: 'Connectors',
    subtitle: 'Connect Slack, Microsoft Teams and TitoDocs for the whole organization. People share records to them, automations post to them, and TitoDocs holds documents written about records.',
    /** Button that opens the form for a new connector. */
    new: 'New connector',
    /** Accessible name of the list of connectors. */
    list: 'Connectors',
    empty: 'No connectors yet',
    emptyHelp: 'Add a Slack channel, a Microsoft Teams channel or a TitoDocs server.',
    howItWorks: 'Webhook addresses, tokens and passwords are encrypted and never shown again. Everyone can share records they can see to an enabled Slack or Teams connector, and create TitoDocs documents for them.',
    /** Accessible name of the connector form. */
    form: 'Connector',
    newTitle: 'New connector',
    /** {name} is the connector's name. */
    editTitle: 'Edit {name}',
    /** Button that creates the connector. */
    create: 'Create connector',
    type: 'Type',
    /** Example connector name. */
    namePlaceholder: '#sales on Slack',
    enabled: 'Enabled',
    slackMode: 'How to post',
    slackBot: 'Slack app (bot token)',
    slackWebhook: 'Incoming webhook',
    botToken: 'Bot token',
    botTokenHelp: 'The Bot User OAuth Token (xoxb-…) of a Slack app with the chat:write scope, invited to the channel.',
    channel: 'Channel',
    channelHelp: 'Channel name or ID, e.g. #sales or C0123456789.',
    webhookUrl: 'Webhook URL',
    slackWebhookHelp: 'From your Slack app › Incoming Webhooks (https://hooks.slack.com/services/…). It always posts to the channel chosen there.',
    teamsWebhookHelp: 'From the channel’s Workflows › “Post to a channel when a webhook request is received” (or an incoming webhook).',
    baseUrl: 'Server address',
    baseUrlHelp: 'The address of your TitoDocs server, e.g. https://docs.example.com.',
    username: 'Username',
    usernameHelp: 'The TitoDocs account that creates and owns the documents.',
    linkAccess: 'Link access',
    linkAccessHelp: 'What people who open a document’s link may do in TitoDocs.',
    access: {
      none: 'Only the account (no link sharing)',
      view: 'View',
      comment: 'Comment',
      edit: 'Edit',
    },
    /** Help of a secret field when editing. */
    keepSecret: 'Leave empty to keep the saved one.',
    /** {name} is the connector's name. */
    created: '{name} connected',
    /** {name} is the connector's name. */
    saved: '{name} saved',
    /** {name} is the connector's name. */
    deleted: '{name} deleted',
    /** Button that tests the connection; {name} is the connector's name (accessible name). */
    test: 'Test {name}',
    /** Visible text of the test button. */
    testShort: 'Test',
    /** {name} is the connector's name. */
    edit: 'Edit {name}',
    /** {name} is the connector's name. */
    delete: 'Delete {name}',
    /** {name} is the connector's name. */
    deleteTitle: 'Delete {name}?',
    deleteMessage: 'Automations that post to it will fail until another connector is chosen. Documents already created stay in TitoDocs.',
    disabled: 'Disabled',
    failing: 'Last use failed',
    /** {time} is a relative time, e.g. "5 minutes ago". */
    lastUsed: 'Last used {time}',
    neverUsed: 'Not used yet',
  },

  share: {
    /** Record menu item. */
    action: 'Share to Slack or Teams',
    /** {name} is the record's name. */
    title: 'Share {name}',
    connector: 'Channel',
    note: 'Note',
    notePlaceholder: 'Add a note for the channel (optional)',
    send: 'Share',
    /** {connector} is the connector's name. */
    shared: 'Shared to {connector}',
    help: 'Posts the record’s name, key fields and a link. Only people who can see the record in titoForce can open it.',
  },

  docs: {
    /** Record menu item. */
    action: 'Create document in TitoDocs',
    title: 'Create a TitoDocs document',
    connector: 'TitoDocs server',
    help: 'Creates an empty document named after the record, shares its link as set up for the connector, and logs the link as a note on the record.',
    create: 'Create document',
    created: 'Document created in TitoDocs',
    open: 'Open document',
  },

  kindle: {
    /** Record menu item. */
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Your Send to Kindle address',
    addressHelp: 'Find it on Amazon under Manage Your Content and Devices › Preferences › Personal Document Settings.',
    approvedSender: 'Amazon only accepts documents from approved senders: add the address you send email from in titoForce to your Approved Personal Document E-mail List.',
    send: 'Send',
    /** {address} is the Kindle address. */
    sent: 'Sent to {address}. It appears on your Kindle in a few minutes.',
  },

  apple: {
    /** Record menu item: downloads a .vcf file. */
    vcard: 'Download contact card (vCard)',
    /** Record menu item: opens Messages (iMessage/SMS); {phone} is the number. */
    messages: 'Message {phone}',
    /** Record menu item: starts a FaceTime video call; {phone} is the number or address. */
    facetime: 'FaceTime {phone}',
    /** Record menu item: starts a FaceTime audio call; {phone} is the number or address. */
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    /** Accessible name of the button; {name} is the file name and {provider} "Google Drive" or "OneDrive". */
    saveTo: 'Save {name} to {provider}',
    /** {name} is the file name and {provider} "Google Drive" or "OneDrive". */
    saved: '“{name}” saved to {provider}',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: 'A private link to a briefing of your open tasks, deals and cases. Add it to Jarvis as a URL knowledge source so Jarvis can answer questions about your work. Jarvis reads the link when it is added: add it again to refresh.',
    create: 'Create link',
    renew: 'New link',
    renewTitle: 'Create a new link?',
    renewMessage: 'The current link stops working.',
    turnOff: 'Turn off',
    turnOffTitle: 'Turn off the Jarvis link?',
    turnOffMessage: 'The link stops working. What Jarvis already read stays in Jarvis until you remove it there.',
    turnedOff: 'Jarvis link turned off',
    on: 'On',
    active: 'Your link is active. It is shown only once: create a new link if you lost it.',
    copyNow: 'Copy it now: it won’t be shown again. Anyone with the link can read the briefing.',
  },

  titoMail: {
    /** Button in the IMAP form that fills in the server settings of an Open Mail (TitoMail) server. */
    preset: 'Use Open Mail (TitoMail) settings',
    presetHelp: 'For an Open Mail server with TLS turned on (IMAPS on port 993, submissions on port 465). Change the server name if it isn’t mail.<your domain>.',
  },

  automation: {
    /** Automation action type. */
    actionType: 'Post to Slack or Teams',
    connector: 'Channel',
    chooseConnector: 'Choose a connector…',
    noConnectors: 'Add a Slack or Microsoft Teams connector in Setup › Connectors first.',
    text: 'Message',
    /** {example} is a template sample, e.g. {{record.name}}. */
    textHelp: 'Up to 2,000 characters; use templates like {example}. A link to the record is added.',
    /** {item} is the numbered action, e.g. "Action 2". */
    problemConnector: '{item}: choose a Slack or Microsoft Teams connector.',
    /** {item} is the numbered action, e.g. "Action 2". */
    problemText: '{item}: enter the message.',
    /** Button that downloads the automation for Open-Workflows; {name} is the automation's name (accessible name). */
    export: 'Export {name} for Open-Workflows',
    exportHelp: 'Downloads the automation as an Open-Workflows workflow (JSON). Webhook addresses are left out.',
  },
};
