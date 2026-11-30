import type { Translation } from '../../index.ts';

export default {
  provider: { google: 'Google', microsoft: 'Microsoft 365', imap: 'Caixa de correio IMAP', ics: 'Endereço de calendário' },
  calendar: { google: 'Google Agenda', microsoft: 'Calendário do Outlook', imap: 'Calendário', ics: 'Calendário assinado' },
  direction: { inbound: 'Entrada', outbound: 'Saída' },
  emailStatus: { sent: 'Enviado', received: 'Recebido', logged: 'Registrado' },
  from: 'De {sender}',
  to: 'Para {recipients}',
  liveCall: { queued: 'Chamando', ringing: 'Tocando', inProgress: 'Em andamento' },
  callOutcome: { connected: 'Atendida', leftVoicemail: 'Deixou mensagem de voz', noAnswer: 'Sem resposta', busy: 'Ocupado', wrongNumber: 'Número errado' },
  attendees: { one: '{count} participante', other: '{count} participantes' },
  size: { bytes: '{n} B', kb: '{n} KB', mb: '{n} MB' },
  readError: 'Não foi possível ler “{name}”',
} satisfies Translation['integrations'];
