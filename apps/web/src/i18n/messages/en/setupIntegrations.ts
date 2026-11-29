import { plural } from '../../plural.ts';

/** Setup › Integrations: email, calendar and phone settings of the organization. */
export default {
  /** Page title. */
  title: 'Integrations',
  subtitle: 'Email, calendars, phone calls and files. Providers are configured with server environment variables.',
  /** {link} is a link labelled with settingsLink. */
  intro: 'People connect their own mailboxes and calendars, add their phone number and get a calendar link in {link}.',
  /** Name of the personal settings page, as a link at the end of intro. */
  settingsLink: 'My settings',
  /** Followed by the names of server environment variables. */
  setWith: 'Set with',
  /** Badge: the integration is set up on the server. */
  configured: 'Configured',
  notConfigured: 'Not configured',

  server: {
    title: 'Server',
    /** Badges: whether the server's secret key (used to encrypt passwords and tokens) is set. */
    secretKeySet: 'Secret key set',
    noSecretKey: 'No secret key',
    /** The URL at which people and providers reach titoForce. */
    publicAddress: 'Public address',
    publicAddressHelp: 'Google and Microsoft sign-in, calendar links and Twilio webhooks use this address, so it must be the one people and providers reach titoForce at.',
    noSecretKeyWarning:
      'Passwords and tokens of connected accounts are encrypted with a key stored in the database. Set a secret key so that a copy of the database alone does not expose them. In production, accounts cannot be connected until it is set.',
  },

  /** Server that sends email for people who have not connected their own mailbox. */
  relay: {
    title: 'Email relay',
    /** {from}: the email address the relay sends from (shown in bold). */
    on: 'People without a connected mailbox send from {from}, with replies going to their own address.',
    off: 'Without a relay, only people who connect a mailbox can send email from titoForce. Everyone can still log emails.',
  },

  sync: {
    title: 'Sync and files',
    /** {count}: minutes between two syncs; {size}: the maximum size of a file, e.g. “10 MB”. */
    interval: plural({
      one: 'Connected accounts are synced every {count} minute. Files can be up to {size} each.',
      other: 'Connected accounts are synced every {count} minutes. Files can be up to {size} each.',
    }),
    /** {size}: the maximum size of a file, e.g. “10 MB”. */
    manual: 'Automatic sync is off; people sync accounts by hand. Files can be up to {size} each.',
  },

  google: {
    /** “Web application” is an option in the Google Cloud console: use its name in your language. */
    help: 'Gmail and Google Calendar. In Google Cloud, enable the Gmail API and Google Calendar API, and create an OAuth client of type “Web application” with this redirect URI:',
    /** Label of the URI to copy into the Google Cloud console. */
    redirect: 'Google redirect URI',
    verification:
      'titoForce asks to read Gmail, which Google treats as a restricted scope: unless the OAuth app is internal to your Google Workspace, Google has to verify it before other people can connect.',
  },

  microsoft: {
    help: 'Outlook mail and calendar through Microsoft Graph. Register an app in Microsoft Entra ID with a client secret and this Web redirect URI:',
    /** Label of the URI to copy into Microsoft Entra ID. */
    redirect: 'Microsoft redirect URI',
    /** User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite, offline_access and TITO_MICROSOFT_TENANT are technical names: keep them unchanged. */
    permissions:
      'Delegated permissions: User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite and offline_access. Unless TITO_MICROSOFT_TENANT is set to your tenant ID, the app must accept accounts in any organizational directory.',
  },

  twilio: {
    title: 'Twilio phone calls',
    /** {number}: the company's Twilio phone number (shown in bold). “Click-to-call” is calling a number by clicking it in titoForce. */
    on: "Calls go out from {number}. Click-to-call rings the person's own phone first; when they press 1, Twilio connects the customer. Calls to the number ring the owner of the caller's record; unknown callers, and owners without a phone number, fall back to the first administrator.",
    off: 'Click-to-call and inbound call logging. Without Twilio, people log calls by hand.',
    /** Label of the URL to paste into the Twilio console. “A call comes in” is the setting's name in the Twilio console, which is only in English: keep it unchanged. */
    webhook: '“A call comes in” webhook of the number (HTTP POST)',
    /** Name of the URL above, used by the copy button. */
    webhookLabel: 'Twilio voice webhook',
    signature: "titoForce sets status callbacks on each call itself. Requests are checked against Twilio's signature, which covers the public address.",
  },

  /** Mailboxes and calendars people have connected, counted by provider. */
  accounts: {
    title: 'Connected accounts',
    empty: 'Nobody has connected a mailbox or calendar yet.',
    /** Accessible name of the table. */
    table: 'Connected accounts by provider',
    /** Column headers. “Accounts” is the number of connected email or calendar accounts, not CRM accounts. */
    provider: 'Provider',
    accounts: 'Accounts',
    failing: 'With sync errors',
  },
};
