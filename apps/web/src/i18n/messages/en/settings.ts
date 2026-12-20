import { plural } from '../../plural.ts';

export default {
  title: 'My settings',

  profile: {
    title: 'Profile',
    /** The user's job title. */
    jobTitle: 'Title',
    /** {link}: a link labelled with profile.usersLink. */
    adminHint: 'Edit names, titles and roles in {link}.',
    /** Link to the Users page of Setup. */
    usersLink: 'Setup › Users',
    askAdmin: 'Ask an administrator to change your name, title or role.',
  },

  password: {
    title: 'Change password',
    current: 'Current password',
    new: 'New password',
    help: 'At least 8 characters.',
    confirm: 'Confirm new password',
    mismatch: 'Passwords do not match',
    submit: 'Update password',
    changed: 'Password changed. Your other sessions were signed out.',
    /** For users who sign in only through their organization's identity provider. */
    ssoOnly: 'You sign in with single sign-on, so you have no titoForce password to change.',
  },

  /** Two-factor authentication: a code from an authenticator app when signing in with a password. */
  mfa: {
    title: 'Two-factor authentication',
    /** Status badge. */
    on: 'On',
    off: 'Off',
    ssoOnly: 'You sign in with single sign-on, so your identity provider handles two-factor authentication.',
    /** {date}: date and time. */
    turnedOnAt: 'Turned on {date}',
    codesLeft: plural({ one: '{count} recovery code left', other: '{count} recovery codes left' }),
    /** Shown instead of codesLeft when few recovery codes are left. */
    lowCodes: plural({
      one: '{count} recovery code left. Generate new ones so you can still sign in if you lose your authenticator app.',
      other: '{count} recovery codes left. Generate new ones so you can still sign in if you lose your authenticator app.',
    }),
    newCodes: 'New recovery codes',
    /** Button (verb). */
    turnOff: 'Turn off',
    required: 'Your role requires two-factor authentication.',
    intro: 'Protect your account with a code from an authenticator app when you sign in with your password.',
    requiredSetup: 'Your role requires two-factor authentication. Set it up now, or you will be asked to at your next sign-in.',
    setUp: 'Set up two-factor authentication',
    anyCodeHelp: 'The 6-digit code from your authenticator app, or a recovery code.',
    appCodeHelp: 'The 6-digit code your app shows for titoForce.',
    /** Button (verb). */
    turnOn: 'Turn on',
    turnedOn: 'Two-factor authentication is on',
    turnedOnDetail: 'Two-factor authentication is on. You were signed out on your other devices. If you lose your authenticator app, sign in with one of these recovery codes.',
    newCodesIntro: 'Your current recovery codes will stop working.',
    generateCodes: 'Generate codes',
    newCodesDone: 'Here are your new recovery codes. The old ones no longer work.',
    turnOffTitle: 'Turn off two-factor authentication',
    turnOffIntro: 'You will sign in with just your password, and your recovery codes will stop working.',
    turnedOff: 'Two-factor authentication is off',
  },

  appearance: {
    title: 'Appearance',
    solid: 'Use solid backgrounds instead of translucent glass in this browser',
  },

  language: {
    title: 'Language',
    help: 'The language of titoForce on every device you sign in to. Labels that your administrators have not translated stay in English.',
    /** Option: follow the language of the browser or phone. */
    browserDefault: 'Browser language ({language})',
  },

  defaultApp: {
    title: 'Default app',
    help: 'Where you land after signing in. Switching apps from the app launcher also updates this (saved in this browser).',
    /** {app}: name of the app. */
    changed: '{app} is now your default app',
  },

  ai: {
    title: 'AI provider',
    connected: 'Connected',
    offline: 'Offline mode',
    /** An AI provider that implements the OpenAI API. */
    openai: 'OpenAI-compatible',
    rulesEngine: 'Built-in rules engine',
    /** {host}: host name of the API that model calls go to, e.g. bedrock-runtime.us-west-2.amazonaws.com. */
    endpoint: 'Model calls go to {host}.',
    configuredBy: 'The provider is configured by an administrator through server environment variables.',
  },

  access: {
    title: 'Your access',
    capabilities: {
      setup: 'Administer setup',
      manageAutomations: 'Manage automations, reports & dashboards',
      manageAgents: 'Manage AI agents',
      viewSensitive: 'View sensitive fields',
      requireMfa: 'Two-factor authentication required',
    },
    /** Column header: permission to read the object's records. */
    read: 'Read',
    /** Column header: permission to create records of the object. */
    create: 'Create',
    /** Column header: permission to edit the object's records. */
    edit: 'Edit',
    /** Column header: permission to delete the object's records. */
    delete: 'Delete',
    /** Access level: all records of the object. */
    all: 'All',
    /** Access level: only the records the user owns. */
    own: 'Own',
    /** {own}: the access level label “Own”. */
    footnote: '“{own}” means records you own. Objects you cannot read are hidden.',
  },
};
