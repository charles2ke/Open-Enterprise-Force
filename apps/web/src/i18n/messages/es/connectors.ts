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
      'Conecte Slack, Microsoft Teams y TitoDocs para toda la organización. Los usuarios comparten registros en ellos, las automatizaciones publican en ellos y TitoDocs guarda los documentos redactados sobre los registros.',
    new: 'Nuevo conector',
    list: 'Conectores',
    empty: 'Todavía no hay conectores',
    emptyHelp: 'Añada un canal de Slack, un canal de Microsoft Teams o un servidor de TitoDocs.',
    howItWorks:
      'Las direcciones de webhook, los tokens y las contraseñas se cifran y no se vuelven a mostrar. Cualquier usuario puede compartir los registros que puede ver en un conector de Slack o Teams habilitado y crear documentos de TitoDocs sobre ellos.',
    form: 'Conector',
    newTitle: 'Nuevo conector',
    editTitle: 'Editar {name}',
    create: 'Crear conector',
    type: 'Tipo',
    namePlaceholder: '#sales en Slack',
    enabled: 'Habilitado',
    slackMode: 'Cómo publicar',
    slackBot: 'App de Slack (token de bot)',
    slackWebhook: 'Webhook entrante',
    botToken: 'Token de bot',
    botTokenHelp:
      'El Bot User OAuth Token (xoxb-…) de una app de Slack con el ámbito chat:write, invitada al canal.',
    channel: 'Canal',
    channelHelp: 'Nombre o ID del canal, p. ej., #sales o C0123456789.',
    webhookUrl: 'URL del webhook',
    slackWebhookHelp:
      'Desde su app de Slack › Incoming Webhooks (https://hooks.slack.com/services/…). Siempre publica en el canal elegido allí.',
    teamsWebhookHelp:
      'Desde Flujos de trabajo del canal › «Publicar en un canal cuando se reciba una solicitud de webhook» (o un webhook entrante).',
    baseUrl: 'Dirección del servidor',
    baseUrlHelp: 'La dirección de su servidor de TitoDocs, p. ej., https://docs.example.com.',
    username: 'Nombre de usuario',
    usernameHelp: 'La cuenta de TitoDocs que crea los documentos y es su propietaria.',
    linkAccess: 'Acceso mediante enlace',
    linkAccessHelp: 'Lo que pueden hacer en TitoDocs las personas que abren el enlace de un documento.',
    access: {
      none: 'Solo la cuenta (sin compartir por enlace)',
      view: 'Ver',
      comment: 'Comentar',
      edit: 'Editar',
    },
    keepSecret: 'Déjelo vacío para conservar el valor guardado.',
    created: '{name} conectado',
    saved: '{name} guardado',
    deleted: '{name} eliminado',
    test: 'Probar {name}',
    testShort: 'Probar',
    edit: 'Editar {name}',
    delete: 'Eliminar {name}',
    deleteTitle: '¿Eliminar {name}?',
    deleteMessage:
      'Las automatizaciones que publican en él fallarán hasta que se elija otro conector. Los documentos ya creados se conservan en TitoDocs.',
    disabled: 'Deshabilitado',
    failing: 'El último uso falló',
    lastUsed: 'Último uso: {time}',
    neverUsed: 'Aún no se ha usado',
  },

  share: {
    action: 'Compartir en Slack o Teams',
    title: 'Compartir {name}',
    connector: 'Canal',
    note: 'Nota',
    notePlaceholder: 'Añada una nota para el canal (opcional)',
    send: 'Compartir',
    shared: 'Compartido en {connector}',
    help: 'Publica el nombre del registro, sus campos clave y un enlace. Solo las personas que pueden ver el registro en titoForce pueden abrirlo.',
  },

  docs: {
    action: 'Crear documento en TitoDocs',
    title: 'Crear un documento de TitoDocs',
    connector: 'Servidor de TitoDocs',
    help: 'Crea un documento vacío con el nombre del registro, comparte su enlace según la configuración del conector y registra el enlace como nota en el registro.',
    create: 'Crear documento',
    created: 'Documento creado en TitoDocs',
    open: 'Abrir documento',
  },

  kindle: {
    action: 'Send to Kindle',
    title: 'Send to Kindle',
    address: 'Su dirección de Send to Kindle',
    addressHelp:
      'Búsquela en Amazon en Administrar contenido y dispositivos › Preferencias › Configuración de documentos personales.',
    approvedSender:
      'Amazon solo acepta documentos de remitentes aprobados: añada la dirección desde la que envía correos en titoForce a su lista de correos electrónicos aprobados para documentos personales.',
    send: 'Enviar',
    sent: 'Enviado a {address}. Aparecerá en su Kindle en unos minutos.',
  },

  apple: {
    vcard: 'Descargar tarjeta de contacto (vCard)',
    messages: 'Enviar mensaje a {phone}',
    facetime: 'FaceTime {phone}',
    facetimeAudio: 'FaceTime Audio {phone}',
  },

  files: {
    saveTo: 'Guardar {name} en {provider}',
    saved: '«{name}» guardado en {provider}',
    googleDrive: 'Google Drive',
    oneDrive: 'OneDrive',
  },

  jarvis: {
    title: 'Jarvis',
    help: 'Un enlace privado a un resumen de sus tareas, oportunidades y casos abiertos. Añádalo en Jarvis como fuente de conocimiento de tipo URL para que Jarvis pueda responder preguntas sobre su trabajo. Jarvis lee el enlace al añadirlo: vuelva a añadirlo para actualizarlo.',
    create: 'Crear enlace',
    renew: 'Nuevo enlace',
    renewTitle: '¿Crear un enlace nuevo?',
    renewMessage: 'El enlace actual dejará de funcionar.',
    turnOff: 'Desactivar',
    turnOffTitle: '¿Desactivar el enlace de Jarvis?',
    turnOffMessage:
      'El enlace dejará de funcionar. Lo que Jarvis ya haya leído permanece en Jarvis hasta que lo elimine allí.',
    turnedOff: 'Enlace de Jarvis desactivado',
    on: 'Activado',
    active: 'Su enlace está activo. Solo se muestra una vez: cree un enlace nuevo si lo ha perdido.',
    copyNow: 'Cópielo ahora: no se volverá a mostrar. Cualquier persona con el enlace puede leer el resumen.',
  },

  titoMail: {
    preset: 'Usar la configuración de Open Mail (TitoMail)',
    presetHelp:
      'Para un servidor de Open Mail con TLS activado (IMAPS en el puerto 993, envío en el puerto 465). Cambie el nombre del servidor si no es mail.<your domain>.',
  },

  automation: {
    actionType: 'Publicar en Slack o Teams',
    connector: 'Canal',
    chooseConnector: 'Elija un conector…',
    noConnectors: 'Primero añada un conector de Slack o Microsoft Teams en Configuración › Conectores.',
    text: 'Mensaje',
    textHelp: 'Hasta 2000 caracteres; use plantillas como {example}. Se añade un enlace al registro.',
    problemConnector: '{item}: elija un conector de Slack o Microsoft Teams.',
    problemText: '{item}: introduzca el mensaje.',
    export: 'Exportar {name} para Open-Workflows',
    exportHelp: 'Descarga la automatización como flujo de trabajo de Open-Workflows (JSON). Las direcciones de webhook se omiten.',
  },
} satisfies Translation['connectors'];
