import type { Translation } from '../../index.ts';

export default {
  provider: { google: 'Google', microsoft: 'Microsoft 365', imap: 'Buzón IMAP', ics: 'Dirección de calendario' },
  calendar: { google: 'Google Calendar', microsoft: 'Calendario de Outlook', imap: 'Calendario', ics: 'Calendario suscrito' },
  direction: { inbound: 'Entrante', outbound: 'Saliente' },
  emailStatus: { sent: 'Enviado', received: 'Recibido', logged: 'Registrado' },
  from: 'De {sender}',
  to: 'Para {recipients}',
  liveCall: { queued: 'Llamando', ringing: 'Sonando', inProgress: 'En curso' },
  callOutcome: { connected: 'Conectada', leftVoicemail: 'Mensaje de voz dejado', noAnswer: 'Sin respuesta', busy: 'Ocupado', wrongNumber: 'Número equivocado' },
  attendees: { one: '{count} asistente', other: '{count} asistentes' },
  size: { bytes: '{n} B', kb: '{n} KB', mb: '{n} MB' },
  readError: 'No se pudo leer “{name}”',
} satisfies Translation['integrations'];
