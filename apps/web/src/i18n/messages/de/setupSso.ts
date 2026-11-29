import type { Translation } from '../../index.ts';

export default {
  title: 'Single Sign-On',
  subtitle:
    'Personen können sich über den Identitätsanbieter Ihrer Organisation anmelden, mit OpenID Connect oder SAML 2.0. Dazu gibt es auf der Anmeldeseite für jeden Anbieter eine Schaltfläche wie „Mit Okta anmelden“. Die vom Identitätsanbieter verifizierte E-Mail-Adresse muss zu einem aktiven Benutzer gehören, es sei denn, der Anbieter legt Benutzer bei der ersten Anmeldung an. Die Multi-Faktor-Authentifizierung für diese Anmeldungen übernimmt der Identitätsanbieter. Single Logout wird nicht unterstützt.',
  newProvider: 'Neuer Anbieter',
  baseUrlHint: 'Die Adressen der Anbieter beginnen mit {baseUrl}. Wenn Personen oder der Identitätsanbieter titoForce unter einer anderen Adresse erreichen, setzen Sie TITO_PUBLIC_URL auf dem Server.',
  edit: '{name} bearbeiten',
  delete: '{name} löschen',

  empty: {
    title: 'Noch keine Single-Sign-On-Anbieter',
    text: 'Verbinden Sie einen Identitätsanbieter wie Okta, Microsoft Entra ID oder Google Workspace.',
    action: 'Fügen Sie Ihren ersten Anbieter hinzu',
  },

  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'Für die meisten Identitätsanbieter, z. B. Okta, Microsoft Entra ID, Google Workspace oder Auth0.',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'Für Identitätsanbieter, die nur SAML anbieten, z. B. AD FS.',
    },
  },

  urls: {
    redirect: 'Umleitungs-URI',
    acs: 'ACS-URL',
    entityId: 'Entitäts-ID',
    metadata: 'Metadaten-URL',
  },

  copy: {
    label: '{label} kopieren',
    copied: '{label} kopiert',
    failed: 'Kopieren nicht möglich. Markieren Sie den Text und kopieren Sie ihn manuell.',
  },

  fields: {
    id: 'ID',
    issuer: 'Aussteller-URL',
    clientId: 'Client-ID',
    clientSecret: 'Geheimer Clientschlüssel',
    scopes: 'Bereiche',
    tokenAuth: 'Authentifizierung am Tokenendpunkt',
    entryPoint: 'Single-Sign-On-URL',
    idpIssuer: 'Aussteller des Identitätsanbieters',
    cert: 'Signaturzertifikat',
    spEntityId: 'Entitäts-ID des Dienstanbieters',
    emailAttribute: 'E-Mail-Attribut',
    nameAttribute: 'Namensattribut',
    defaultRole: 'Standardrolle',
    allowedDomains: 'Zulässige E-Mail-Domains',
  },

  tokenAuthMethods: {
    basic: 'Basic-Authentifizierung (client_secret_basic)',
    post: 'POST-Body (client_secret_post)',
  },

  form: {
    newTitle: 'Neuer Single-Sign-On-Anbieter',
    typeLocked: 'Der Typ eines Anbieters kann nicht geändert werden.',
    nameHelp: 'Wird auf der Anmeldeseite als „Mit {name} anmelden“ angezeigt.',
    idHelp: 'Teil der Adressen unten. Kann später nicht mehr geändert werden.',
    idLocked: 'Die ID eines Anbieters kann nicht geändert werden.',
    idInvalid: 'Verwenden Sie 2–40 Kleinbuchstaben, Ziffern und Bindestriche, beginnend mit einem Buchstaben.',
    idTaken: 'Es gibt bereits einen Anbieter mit dieser ID.',
    enabledHelp: 'Deaktivierte Anbieter werden auf der Anmeldeseite nicht angezeigt und können nicht zur Anmeldung verwendet werden.',
    addresses: {
      title: 'Zu registrierende Adressen',
      oidc: 'Fügen Sie diesen Umleitungs-URI der Anwendung hinzu, die Sie beim Identitätsanbieter registrieren.',
      saml: 'Geben Sie diese Adressen beim Identitätsanbieter ein oder lassen Sie ihn sie über die Metadaten-URL abrufen.',
    },
    oidc: {
      title: 'OpenID-Connect-Einstellungen',
      issuerHelp: 'Die https://-Adresse des Identitätsanbieters, ohne /.well-known/openid-configuration.',
      secretHelp: 'Setzen Sie TITO_SECRET_KEY auf dem Server, um geheime Clientschlüssel in der Datenbank zu verschlüsseln.',
      secretHelpPublic: 'Für einen öffentlichen Client leer lassen. Setzen Sie TITO_SECRET_KEY auf dem Server, um geheime Clientschlüssel in der Datenbank zu verschlüsseln.',
      secretStored: 'Hinterlegt – leer lassen, um ihn beizubehalten',
      removeSecret: 'Hinterlegten geheimen Clientschlüssel entfernen',
      scopesHelp: 'Durch Leerzeichen getrennt. openid ist immer enthalten.',
      tokenAuthHelp: 'Wie titoForce den geheimen Clientschlüssel an den Identitätsanbieter sendet.',
    },
    saml: {
      title: 'SAML-2.0-Einstellungen',
      entryPointHelp: 'Die https://-Adresse, die Anmeldeanfragen empfängt (HTTP-Redirect-Binding).',
      idpIssuerHelp: 'Die Entitäts-ID des Identitätsanbieters. Leer lassen, um den Aussteller nicht zu prüfen.',
      certHelp: 'Das Signaturzertifikat des Identitätsanbieters im PEM-Format.',
      spEntityIdHelp: 'Leer lassen, um die Metadaten-URL zu verwenden.',
      emailAttributeHelp: 'Leer lassen, wenn die NameID die E-Mail-Adresse ist.',
      nameAttributeHelp: 'Leer lassen, um ein gängiges Attribut wie displayName zu verwenden.',
    },
    access: {
      title: 'Wer sich anmelden kann',
      jit: 'Benutzer bei der ersten Anmeldung anlegen',
      jitOn: 'Personen, deren E-Mail-Adresse noch zu keinem Benutzer gehört, erhalten einen neuen Benutzer mit der Standardrolle.',
      jitOff: 'Nur bestehende, aktive Benutzer können sich anmelden. Ihre E-Mail-Adresse muss mit der des Identitätsanbieters übereinstimmen.',
      defaultRoleHelp: 'Die Rolle, die neue Benutzer erhalten. Rollen mit Setup-Zugriff können nicht verwendet werden.',
      chooseRole: 'Rolle auswählen…',
      allowedDomainsHelp: 'Eine pro Zeile oder durch Kommas getrennt. Leer lassen, um alle Domains zuzulassen.',
    },
    problems: {
      name: 'Geben Sie einen Namen ein.',
      id: 'Geben Sie eine ID ein.',
      fixId: 'Korrigieren Sie die ID.',
      issuer: 'Geben Sie die Aussteller-URL ein.',
      clientId: 'Geben Sie die Client-ID ein.',
      entryPoint: 'Geben Sie die Single-Sign-On-URL ein.',
      cert: 'Fügen Sie das Signaturzertifikat ein.',
      defaultRole: 'Wählen Sie die Standardrolle aus.',
    },
  },

  card: {
    enabledLabel: '{name} aktiviert',
    register: 'Beim Identitätsanbieter registrieren',
    secretStored: 'Hinterlegt',
    secretNone: 'Nicht hinterlegt',
    issuerNotChecked: 'Nicht geprüft',
    newUsers: 'Neue Benutzer',
    createsUsers: 'Legt Benutzer mit der Rolle {role} an',
    existingOnly: 'Nur bestehende Benutzer können sich anmelden',
    anyDomain: 'Alle Domains',
    noRole: 'keine',
  },

  toasts: {
    added: '{name} hinzugefügt',
    saved: '{name} gespeichert',
    deleted: '{name} gelöscht',
    enabled: '{name} aktiviert',
    disabled: '{name} deaktiviert',
  },

  deleteDialog: {
    title: '{name} löschen?',
    message: 'Personen können sich nicht mehr mit {name} anmelden. Ihre Benutzer bleiben erhalten, aber wer kein Passwort hat, kann sich erst wieder anmelden, wenn er eines bekommt.',
    confirm: 'Anbieter löschen',
  },
} satisfies Translation['setupSso'];
