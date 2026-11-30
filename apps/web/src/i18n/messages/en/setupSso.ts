/**
 * Setup › Single Sign-On: identity providers (OIDC and SAML) people sign in with.
 * Product and protocol names (titoForce, OpenID Connect, SAML, Okta, Microsoft Entra ID…) stay unchanged. For the names of
 * provider settings, use the wording identity providers use in your language, so administrators can match the fields.
 */
export default {
  /** Page title: same wording as the Single Sign-On item of the Setup menu. */
  title: 'Single Sign-On',
  /** “Sign in with” starts the label of the provider buttons on the sign-in page (e.g. “Sign in with Okta”): use the same wording as those buttons. */
  subtitle:
    'Let people sign in with your identity provider, using OpenID Connect or SAML 2.0. On the sign-in page they click “Sign in with” and the provider’s name. The verified email address from the identity provider must match an active user, unless the provider creates users on first sign-in. The identity provider handles multi-factor authentication for these sign-ins. Single logout isn’t supported.',
  newProvider: 'New provider',
  /** {baseUrl} is the web address of this titoForce server, e.g. https://crm.example.com. TITO_PUBLIC_URL is a server setting: keep it unchanged. */
  baseUrlHint: 'Provider addresses start with {baseUrl}. If people or the identity provider reach titoForce at another address, set TITO_PUBLIC_URL on the server.',
  /** {name} is the name of a provider. */
  edit: 'Edit {name}',
  /** {name} is the name of a provider. */
  delete: 'Delete {name}',

  empty: {
    title: 'No single sign-on providers yet',
    text: 'Connect an identity provider such as Okta, Microsoft Entra ID or Google Workspace.',
    /** Button. */
    action: 'Add your first provider',
  },

  /** Kinds of provider, by sign-in protocol. The labels are protocol names. */
  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'For most identity providers, e.g. Okta, Microsoft Entra ID, Google Workspace or Auth0.',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'For identity providers that only offer SAML, e.g. AD FS.',
    },
  },

  /** Addresses of titoForce to enter at the identity provider (names of identity provider settings). */
  urls: {
    redirect: 'Redirect URI',
    /** SAML Assertion Consumer Service URL. */
    acs: 'ACS URL',
    /** SAML entity ID of titoForce. */
    entityId: 'Entity ID',
    metadata: 'Metadata URL',
  },

  /** Copy buttons next to the addresses. */
  copy: {
    /** Accessible name of the button; {label} is the name of an address, e.g. “Redirect URI”. */
    label: 'Copy {label}',
    /** {label} is the name of an address, e.g. “Redirect URI”. */
    copied: '{label} copied',
    failed: 'Couldn’t copy. Select the text and copy it instead.',
  },

  /** Provider settings: form labels, also shown on each provider. */
  fields: {
    /** Short, permanent identifier of the provider, part of its addresses. */
    id: 'ID',
    /** OpenID Connect: the base address of the identity provider. */
    issuer: 'Issuer URL',
    clientId: 'Client ID',
    clientSecret: 'Client secret',
    /** OpenID Connect scopes: what titoForce asks the identity provider for. */
    scopes: 'Scopes',
    /** How titoForce proves its identity to the identity provider's token endpoint. */
    tokenAuth: 'Token endpoint authentication',
    /** SAML: the identity provider's address that receives sign-in requests. */
    entryPoint: 'Single sign-on URL',
    /** SAML: the identity provider's entity ID, checked in its responses. */
    idpIssuer: 'Identity provider issuer',
    cert: 'Signing certificate',
    /** SAML: the identifier of titoForce (the service provider) at the identity provider. */
    spEntityId: 'Service provider entity ID',
    /** SAML attribute that holds the person's email address. */
    emailAttribute: 'Email attribute',
    /** SAML attribute that holds the person's name. */
    nameAttribute: 'Name attribute',
    /** Role of the users created on their first sign-in. */
    defaultRole: 'Default role',
    allowedDomains: 'Allowed email domains',
  },

  /** Options of “Token endpoint authentication”. The names in parentheses are technical values: keep them unchanged. */
  tokenAuthMethods: {
    /** The client secret is sent with HTTP Basic authentication. */
    basic: 'Basic (client_secret_basic)',
    /** The client secret is sent in the body of the HTTP POST request. */
    post: 'POST body (client_secret_post)',
  },

  /** Dialog to add or edit a provider. */
  form: {
    newTitle: 'New single sign-on provider',
    typeLocked: 'The type of a provider can’t be changed.',
    /** {name} is the provider name typed so far (“…” while empty). “Sign in with {name}” is the provider's button on the sign-in page. */
    nameHelp: 'Shown on the sign-in page as “Sign in with {name}”.',
    idHelp: 'Part of the addresses below. It can’t be changed later.',
    idLocked: 'The ID of a provider can’t be changed.',
    idInvalid: 'Use 2–40 lowercase letters, numbers and dashes, starting with a letter.',
    idTaken: 'A provider with this ID already exists.',
    enabledHelp: 'Turned-off providers aren’t shown on the sign-in page and can’t be used to sign in.',
    addresses: {
      title: 'Addresses to register',
      oidc: 'Add this redirect URI to the application you register with the identity provider.',
      saml: 'Give these to the identity provider, or let it read them from the metadata URL.',
    },
    oidc: {
      title: 'OpenID Connect settings',
      /** “https://” and “/.well-known/openid-configuration” are technical: keep them unchanged. */
      issuerHelp: 'The https:// address of the identity provider, without /.well-known/openid-configuration.',
      /** TITO_SECRET_KEY is a server setting: keep it unchanged. */
      secretHelp: 'Set TITO_SECRET_KEY on the server to encrypt client secrets in the database.',
      /** Variant of `secretHelp` when no secret is stored yet; a public client has no secret. TITO_SECRET_KEY is a server setting: keep it unchanged. */
      secretHelpPublic: 'Leave empty for a public client. Set TITO_SECRET_KEY on the server to encrypt client secrets in the database.',
      /** Placeholder of the client secret field when a secret is stored. */
      secretStored: 'Stored — leave blank to keep it',
      /** Checkbox. */
      removeSecret: 'Remove stored secret',
      /** “openid” is the name of a scope: keep it unchanged. */
      scopesHelp: 'Separated by spaces. openid is always included.',
      tokenAuthHelp: 'How titoForce sends the client secret to the identity provider.',
    },
    saml: {
      title: 'SAML 2.0 settings',
      /** “https://” is technical; “HTTP-Redirect” is the name of a SAML binding: keep them unchanged. */
      entryPointHelp: 'The https:// address that receives sign-in requests (HTTP-Redirect binding).',
      idpIssuerHelp: 'The identity provider’s entity ID. Leave empty to skip the issuer check.',
      /** PEM is a certificate file format. */
      certHelp: 'The identity provider’s signing certificate in PEM format.',
      spEntityIdHelp: 'Leave empty to use the metadata URL.',
      /** NameID is the SAML user identifier: keep it unchanged. */
      emailAttributeHelp: 'Leave empty when the NameID is the email address.',
      /** displayName is the name of an attribute: keep it unchanged. */
      nameAttributeHelp: 'Leave empty to use a common one, such as displayName.',
    },
    access: {
      title: 'Who can sign in',
      /** Switch: people without a user get one when they first sign in with this provider. */
      jit: 'Create users on first sign-in',
      jitOn: 'People whose email address doesn’t match a user yet get a new user with the default role.',
      jitOff: 'Only existing, active users can sign in. Their email address must match the one from the identity provider.',
      /** “Setup” is the name of the administration area. */
      defaultRoleHelp: 'The role new users get. Roles with Setup access can’t be used.',
      chooseRole: 'Choose a role…',
      allowedDomainsHelp: 'One per line or separated by commas. Leave empty to allow any domain.',
    },
    /** Why the form can't be saved yet, shown next to the Save button. */
    problems: {
      name: 'Enter a name.',
      id: 'Enter an ID.',
      fixId: 'Fix the ID.',
      issuer: 'Enter the issuer URL.',
      clientId: 'Enter the client ID.',
      entryPoint: 'Enter the single sign-on URL.',
      cert: 'Paste the signing certificate.',
      defaultRole: 'Choose the default role.',
    },
  },

  /** Settings shown on each provider. */
  card: {
    /** Accessible name of the switch that turns the provider on or off; {name} is the provider name. */
    enabledLabel: '{name} enabled',
    /** Heading above the addresses to enter at the identity provider. */
    register: 'Register with the identity provider',
    /** Client secret: a secret is stored. */
    secretStored: 'Stored',
    /** Client secret: no secret is stored. */
    secretNone: 'None',
    /** Identity provider issuer: none is set, so responses aren't checked for it. */
    issuerNotChecked: 'Not checked',
    /** Label: what happens to people who have no user yet. */
    newUsers: 'New users',
    /** {role} is the name of the role new users get. */
    createsUsers: 'Creates users with role {role}',
    existingOnly: 'Only existing users can sign in',
    /** Allowed email domains: any. */
    anyDomain: 'Any domain',
    /** Stands for {role} in “Creates users with role {role}” when no role is set. */
    noRole: 'none',
  },

  /** {name} is the provider name. */
  toasts: {
    added: '{name} added',
    saved: '{name} saved',
    deleted: '{name} deleted',
    enabled: '{name} enabled',
    disabled: '{name} disabled',
  },

  deleteDialog: {
    /** {name} is the provider name. */
    title: 'Delete {name}?',
    /** {name} is the provider name. */
    message: 'People can no longer sign in with {name}. Their users are kept, but people without a password can’t sign in until they get one.',
    confirm: 'Delete provider',
  },
};
