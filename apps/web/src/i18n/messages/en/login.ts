export default {
  tagline: 'The agentic CRM for your whole company.',
  intro: 'One metadata-driven platform for customers, work and people, with AI agents built in.',
  highlights: {
    sales: 'Sales: leads, accounts, pipeline, quotes and forecasts',
    service: 'Service: cases, knowledge and SLAs',
    work: 'Work: projects, boards, calendars and timelines',
    people: 'People: employees, time off, reviews and hiring',
    ai: 'AI agents that act through the same permissions as you',
  },
  /** "AGPL-3.0" is the name of the software license. */
  license: 'Open source · AGPL-3.0',

  /** Heading of the sign-in form. */
  title: 'Sign in',
  subtitle: 'Welcome back. Enter your work email and password.',
  /** Button (verb) that submits the sign-in form. */
  submit: 'Sign in',

  demo: {
    /** Followed by buttons to sign in as one of the demo company's users. */
    signInAs: 'Demo company: sign in as',
    password: 'Demo password: {password}',
  },

  /** Second sign-in step, for users with two-factor authentication. */
  mfa: {
    code: {
      title: 'Two-factor authentication',
      intro: 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.',
    },
    /** For users whose role requires two-factor authentication but who have not set it up yet. */
    enroll: {
      title: 'Set up two-factor authentication',
      intro: 'Your role requires two-factor authentication. Add titoForce to your authenticator app, then enter the code it shows.',
    },
    recovery: {
      title: 'Save your recovery codes',
      intro: 'Two-factor authentication is set up. Use one of these codes to sign in if you lose your authenticator app.',
    },
    /** Button that checks the code. */
    verify: 'Verify',
    verifyAndSignIn: 'Verify and sign in',
    back: 'Back to sign in',
  },

  /** Single sign-on with the organization's identity provider (such as Okta or Microsoft Entra ID). */
  sso: {
    /** Between the password form and the single sign-on buttons. */
    or: 'or',
    /** {name}: identity provider name, such as "Okta". */
    signInWith: 'Sign in with {name}',
    /** Why single sign-on failed, shown when the identity provider sends the user back. */
    errors: {
      expired: 'Your single sign-on attempt expired or was started in another browser. Please try again.',
      denied: 'The identity provider did not sign you in.',
      failed: 'Single sign-on failed. Please try again, or ask your administrator to check the provider settings.',
      disabled: 'That single sign-on provider is not available.',
      no_email: 'The identity provider did not share your email address.',
      unverified_email: 'The identity provider has not verified your email address.',
      domain_not_allowed: 'Your email address is not in a domain allowed to sign in with this provider.',
      not_provisioned: 'No titoForce user has your email address. Ask your administrator to add you.',
      inactive: 'Your titoForce user is deactivated.',
      rate_limited: 'Too many sign-in attempts. Please wait a minute and try again.',
    },
  },
};
