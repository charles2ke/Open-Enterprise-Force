import type { Translation } from '../../index.ts';

export default {
  provider: { google: 'Google', microsoft: 'Microsoft 365', imap: 'Boîte IMAP', ics: 'Adresse de calendrier' },
  calendar: { google: 'Google Agenda', microsoft: 'Calendrier Outlook', imap: 'Calendrier', ics: 'Calendrier abonné' },
  direction: { inbound: 'Entrant', outbound: 'Sortant' },
  emailStatus: { sent: 'Envoyé', received: 'Reçu', logged: 'Enregistré' },
  from: 'De {sender}',
  to: 'À {recipients}',
  liveCall: { queued: 'Appel en cours', ringing: 'Sonnerie', inProgress: 'En ligne' },
  callOutcome: { connected: 'Joint', leftVoicemail: 'Message vocal laissé', noAnswer: 'Pas de réponse', busy: 'Occupé', wrongNumber: 'Mauvais numéro' },
  attendees: { one: '{count} participant', other: '{count} participants' },
  size: { bytes: '{n} o', kb: '{n} Ko', mb: '{n} Mo' },
  readError: 'Impossible de lire « {name} »',
} satisfies Translation['integrations'];
