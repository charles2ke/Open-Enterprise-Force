import type { Translation } from '../../index.ts';

export default {
  tagline: 'Das agentische CRM für Ihr gesamtes Unternehmen.',
  intro: 'Eine metadatengesteuerte Plattform für Kunden, Arbeit und Personal – mit integrierten KI-Agenten.',
  highlights: {
    sales: 'Vertrieb: Leads, Accounts, Pipeline, Angebote und Prognosen',
    service: 'Service: Kundenvorgänge, Wissensdatenbank und SLAs',
    work: 'Arbeit: Projekte, Boards, Kalender und Zeitachsen',
    people: 'Personal: Mitarbeiter, Abwesenheiten, Beurteilungen und Recruiting',
    ai: 'KI-Agenten, die mit denselben Berechtigungen handeln wie Sie',
  },
  license: 'Open Source · AGPL-3.0',

  title: 'Anmelden',
  subtitle: 'Willkommen zurück. Geben Sie Ihre geschäftliche E-Mail-Adresse und Ihr Passwort ein.',
  submit: 'Anmelden',

  demo: {
    signInAs: 'Demo-Unternehmen: anmelden als',
    password: 'Demo-Passwort: {password}',
  },

  mfa: {
    code: {
      title: 'Zwei-Faktor-Authentifizierung',
      intro: 'Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App oder einen Ihrer Wiederherstellungscodes ein.',
    },
    enroll: {
      title: 'Zwei-Faktor-Authentifizierung einrichten',
      intro: 'Ihre Rolle erfordert die Zwei-Faktor-Authentifizierung. Fügen Sie titoForce Ihrer Authenticator-App hinzu und geben Sie dann den angezeigten Code ein.',
    },
    recovery: {
      title: 'Wiederherstellungscodes speichern',
      intro: 'Die Zwei-Faktor-Authentifizierung ist eingerichtet. Mit einem dieser Codes können Sie sich anmelden, falls Sie Ihre Authenticator-App verlieren.',
    },
    verify: 'Bestätigen',
    verifyAndSignIn: 'Bestätigen und anmelden',
    back: 'Zurück zur Anmeldung',
  },

  sso: {
    or: 'oder',
    signInWith: 'Mit {name} anmelden',
    errors: {
      expired: 'Ihr Single-Sign-On-Versuch ist abgelaufen oder wurde in einem anderen Browser gestartet. Bitte versuchen Sie es erneut.',
      denied: 'Der Identitätsanbieter hat die Anmeldung abgelehnt.',
      failed: 'Single Sign-On ist fehlgeschlagen. Bitte versuchen Sie es erneut oder bitten Sie Ihren Administrator, die Anbietereinstellungen zu prüfen.',
      disabled: 'Dieser Single-Sign-On-Anbieter ist nicht verfügbar.',
      no_email: 'Der Identitätsanbieter hat Ihre E-Mail-Adresse nicht übermittelt.',
      unverified_email: 'Der Identitätsanbieter hat Ihre E-Mail-Adresse nicht bestätigt.',
      domain_not_allowed: 'Ihre E-Mail-Adresse gehört zu keiner Domain, die sich mit diesem Anbieter anmelden darf.',
      not_provisioned: 'Kein titoForce-Benutzer hat Ihre E-Mail-Adresse. Bitten Sie Ihren Administrator, Sie hinzuzufügen.',
      inactive: 'Ihr titoForce-Benutzer ist deaktiviert.',
      rate_limited: 'Zu viele Anmeldeversuche. Bitte warten Sie eine Minute und versuchen Sie es erneut.',
    },
  },
} satisfies Translation['login'];
