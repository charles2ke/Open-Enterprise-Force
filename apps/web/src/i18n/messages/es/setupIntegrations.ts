import type { Translation } from '../../index.ts';

export default {
  title: 'Integraciones',
  subtitle: 'Correo, calendarios, llamadas telefónicas y archivos. Los proveedores se configuran con variables de entorno del servidor.',
  intro: 'Cada persona conecta sus propios buzones y calendarios, añade su número de teléfono y obtiene un enlace de calendario en {link}.',
  settingsLink: 'Mi configuración',
  setWith: 'Se define con',
  configured: 'Configurado',
  notConfigured: 'Sin configurar',

  server: {
    title: 'Servidor',
    secretKeySet: 'Clave secreta definida',
    noSecretKey: 'Sin clave secreta',
    publicAddress: 'Dirección pública',
    publicAddressHelp:
      'El inicio de sesión con Google y Microsoft, los enlaces de calendario y los webhooks de Twilio usan esta dirección, así que debe ser la dirección con la que las personas y los proveedores acceden a titoForce.',
    noSecretKeyWarning:
      'Las contraseñas y los tokens de las cuentas conectadas se cifran con una clave guardada en la base de datos. Defina una clave secreta para que una copia de la base de datos no baste para exponerlos. En producción, no se pueden conectar cuentas hasta que esté definida.',
  },

  relay: {
    title: 'Retransmisión de correo',
    on: 'Las personas sin un buzón conectado envían desde {from}, y las respuestas llegan a su propia dirección.',
    off: 'Sin retransmisión, solo las personas que conectan un buzón pueden enviar correo desde titoForce. Todos pueden seguir registrando correos.',
  },

  sync: {
    title: 'Sincronización y archivos',
    interval: {
      one: 'Las cuentas conectadas se sincronizan cada minuto. Cada archivo puede ocupar hasta {size}.',
      other: 'Las cuentas conectadas se sincronizan cada {count} minutos. Cada archivo puede ocupar hasta {size}.',
    },
    manual: 'La sincronización automática está desactivada; cada persona sincroniza sus cuentas manualmente. Cada archivo puede ocupar hasta {size}.',
  },

  google: {
    help: 'Gmail y Google Calendar. En Google Cloud, habilite Gmail API y Google Calendar API, y cree un cliente OAuth de tipo “Aplicación web” con este URI de redirección:',
    redirect: 'URI de redirección de Google',
    verification:
      'titoForce solicita leer Gmail, que Google considera un permiso restringido: salvo que la aplicación OAuth sea interna de su Google Workspace, Google debe verificarla para que otras personas puedan conectarse.',
  },

  microsoft: {
    help: 'Correo y calendario de Outlook mediante Microsoft Graph. Registre una aplicación en Microsoft Entra ID con un secreto de cliente y este URI de redirección web:',
    redirect: 'URI de redirección de Microsoft',
    permissions:
      'Permisos delegados: User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite y offline_access. Salvo que TITO_MICROSOFT_TENANT tenga el ID de su inquilino, la aplicación debe aceptar cuentas de cualquier directorio organizativo.',
  },

  twilio: {
    title: 'Llamadas telefónicas con Twilio',
    on: 'Las llamadas salen desde el {number}. Al hacer clic para llamar, primero suena el teléfono de la propia persona; cuando pulsa 1, Twilio la conecta con el cliente. Las llamadas a ese número suenan en el teléfono del propietario del registro de quien llama; las de personas desconocidas, y las destinadas a propietarios sin número de teléfono, se desvían al primer administrador.',
    off: 'Clic para llamar y registro de llamadas entrantes. Sin Twilio, cada persona registra sus llamadas manualmente.',
    webhook: 'Webhook “A call comes in” del número (HTTP POST)',
    webhookLabel: 'Webhook de voz de Twilio',
    signature: 'titoForce configura por sí mismo los callbacks de estado de cada llamada. Las solicitudes se verifican con la firma de Twilio, que incluye la dirección pública.',
  },

  accounts: {
    title: 'Cuentas conectadas',
    empty: 'Todavía nadie ha conectado un buzón ni un calendario.',
    table: 'Cuentas conectadas por proveedor',
    provider: 'Proveedor',
    accounts: 'Cuentas',
    failing: 'Con errores de sincronización',
  },
} satisfies Translation['setupIntegrations'];
