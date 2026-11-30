import { plural } from '../../plural.ts';

/** Labels shared by the email, calendar and phone features: account kinds, email and call details, file sizes. */
export default {
  /** Kind of connected account. Google and Microsoft 365 are product names. */
  provider: { google: 'Google', microsoft: 'Microsoft 365', imap: 'IMAP mailbox', ics: 'Calendar address' },
  /** The calendar of a connected account, e.g. on a meeting added to it. */
  calendar: { google: 'Google Calendar', microsoft: 'Outlook calendar', imap: 'Calendar', ics: 'Subscribed calendar' },
  /** Direction of an email or call. */
  direction: { inbound: 'Inbound', outbound: 'Outbound' },
  /** Badge on an email in the timeline. */
  emailStatus: { sent: 'Sent', received: 'Received', logged: 'Logged' },
  /** Sender of an inbound email; {sender} is a name and address. */
  from: 'From {sender}',
  /** Recipients of an outbound email; {recipients} is a list of addresses. */
  to: 'To {recipients}',
  /** Badge on a call that has not ended yet. */
  liveCall: { queued: 'Calling', ringing: 'Ringing', inProgress: 'In progress' },
  /** How a call went. */
  callOutcome: { connected: 'Connected', leftVoicemail: 'Left voicemail', noAnswer: 'No answer', busy: 'Busy', wrongNumber: 'Wrong number' },
  /** Number of people invited to a meeting. */
  attendees: plural({ one: '{count} attendee', other: '{count} attendees' }),
  /** File sizes; {n} is a number. */
  size: { bytes: '{n} B', kb: '{n} KB', mb: '{n} MB' },
  /** {name} is a file name. */
  readError: 'Could not read “{name}”',
};
