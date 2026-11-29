import type { Translation } from '../../index.ts';

export default {
  provider: { google: 'Google', microsoft: 'Microsoft 365', imap: 'IMAP-Postfach', ics: 'Kalenderadresse' },
  calendar: { google: 'Google Kalender', microsoft: 'Outlook-Kalender', imap: 'Kalender', ics: 'Abonnierter Kalender' },
  direction: { inbound: 'Eingehend', outbound: 'Ausgehend' },
  emailStatus: { sent: 'Gesendet', received: 'Empfangen', logged: 'Protokolliert' },
  from: 'Von {sender}',
  to: 'An {recipients}',
  liveCall: { queued: 'Wählt', ringing: 'Klingelt', inProgress: 'Läuft' },
  callOutcome: { connected: 'Verbunden', leftVoicemail: 'Sprachnachricht hinterlassen', noAnswer: 'Keine Antwort', busy: 'Besetzt', wrongNumber: 'Falsche Nummer' },
  attendees: { one: '{count} Teilnehmer', other: '{count} Teilnehmer' },
  size: { bytes: '{n} B', kb: '{n} KB', mb: '{n} MB' },
  readError: '„{name}“ konnte nicht gelesen werden',
} satisfies Translation['integrations'];
