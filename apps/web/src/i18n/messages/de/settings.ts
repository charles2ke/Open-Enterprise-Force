import type { Translation } from '../../index.ts';

export default {
  title: 'Meine Einstellungen',

  profile: {
    title: 'Profil',
    jobTitle: 'Position',
    adminHint: 'Namen, Positionen und Rollen bearbeiten Sie unter {link}.',
    usersLink: 'Setup › Benutzer',
    askAdmin: 'Bitten Sie einen Administrator, Ihren Namen, Ihre Position oder Ihre Rolle zu ändern.',
  },

  password: {
    title: 'Passwort ändern',
    current: 'Aktuelles Passwort',
    new: 'Neues Passwort',
    help: 'Mindestens 8 Zeichen.',
    confirm: 'Neues Passwort bestätigen',
    mismatch: 'Die Passwörter stimmen nicht überein',
    submit: 'Passwort aktualisieren',
    changed: 'Passwort geändert. Ihre anderen Sitzungen wurden abgemeldet.',
    ssoOnly: 'Sie melden sich per Single Sign-On an und haben daher kein titoForce-Passwort, das Sie ändern könnten.',
  },

  mfa: {
    title: 'Zwei-Faktor-Authentifizierung',
    on: 'Ein',
    off: 'Aus',
    ssoOnly: 'Sie melden sich per Single Sign-On an, daher übernimmt Ihr Identitätsanbieter die Zwei-Faktor-Authentifizierung.',
    turnedOnAt: 'Aktiviert am {date}',
    codesLeft: { one: 'Noch {count} Wiederherstellungscode', other: 'Noch {count} Wiederherstellungscodes' },
    lowCodes: {
      one: 'Noch {count} Wiederherstellungscode. Erstellen Sie neue Codes, damit Sie sich auch dann anmelden können, wenn Sie Ihre Authenticator-App verlieren.',
      other: 'Noch {count} Wiederherstellungscodes. Erstellen Sie neue Codes, damit Sie sich auch dann anmelden können, wenn Sie Ihre Authenticator-App verlieren.',
    },
    newCodes: 'Neue Wiederherstellungscodes',
    turnOff: 'Deaktivieren',
    required: 'Ihre Rolle erfordert die Zwei-Faktor-Authentifizierung.',
    intro: 'Schützen Sie Ihr Konto mit einem Code aus einer Authenticator-App, wenn Sie sich mit Ihrem Passwort anmelden.',
    requiredSetup: 'Ihre Rolle erfordert die Zwei-Faktor-Authentifizierung. Richten Sie sie jetzt ein, sonst werden Sie bei der nächsten Anmeldung dazu aufgefordert.',
    setUp: 'Zwei-Faktor-Authentifizierung einrichten',
    anyCodeHelp: 'Der 6-stellige Code aus Ihrer Authenticator-App oder ein Wiederherstellungscode.',
    appCodeHelp: 'Der 6-stellige Code, den Ihre App für titoForce anzeigt.',
    turnOn: 'Aktivieren',
    turnedOn: 'Die Zwei-Faktor-Authentifizierung ist aktiviert',
    turnedOnDetail: 'Die Zwei-Faktor-Authentifizierung ist aktiviert. Sie wurden auf Ihren anderen Geräten abgemeldet. Wenn Sie Ihre Authenticator-App verlieren, melden Sie sich mit einem dieser Wiederherstellungscodes an.',
    newCodesIntro: 'Ihre bisherigen Wiederherstellungscodes funktionieren dann nicht mehr.',
    generateCodes: 'Codes erstellen',
    newCodesDone: 'Hier sind Ihre neuen Wiederherstellungscodes. Die alten funktionieren nicht mehr.',
    turnOffTitle: 'Zwei-Faktor-Authentifizierung deaktivieren',
    turnOffIntro: 'Sie melden sich dann nur mit Ihrem Passwort an, und Ihre Wiederherstellungscodes funktionieren nicht mehr.',
    turnedOff: 'Die Zwei-Faktor-Authentifizierung ist deaktiviert',
  },

  appearance: {
    title: 'Darstellung',
    solid: 'In diesem Browser undurchsichtige Hintergründe statt Glaseffekten verwenden',
  },

  language: {
    title: 'Sprache',
    help: 'Die Sprache von titoForce auf allen Geräten, auf denen Sie sich anmelden. Bezeichnungen, die Ihre Administratoren nicht übersetzt haben, bleiben auf Englisch.',
    browserDefault: 'Browsersprache ({language})',
  },

  defaultApp: {
    title: 'Standard-App',
    help: 'Hier landen Sie nach der Anmeldung. Ein App-Wechsel über den App-Launcher aktualisiert diese Einstellung ebenfalls (in diesem Browser gespeichert).',
    changed: '{app} ist jetzt Ihre Standard-App',
  },

  ai: {
    title: 'KI-Anbieter',
    connected: 'Verbunden',
    offline: 'Offlinemodus',
    openai: 'OpenAI-kompatibel',
    rulesEngine: 'Integrierte Regel-Engine',
    endpoint: 'Modellaufrufe gehen an {host}.',
    configuredBy: 'Der Anbieter wird von einem Administrator über Umgebungsvariablen des Servers konfiguriert.',
  },

  access: {
    title: 'Ihr Zugriff',
    capabilities: {
      setup: 'Setup verwalten',
      manageAutomations: 'Automatisierungen, Berichte & Dashboards verwalten',
      manageAgents: 'KI-Agenten verwalten',
      viewSensitive: 'Vertrauliche Felder anzeigen',
      requireMfa: 'Zwei-Faktor-Authentifizierung erforderlich',
    },
    read: 'Lesen',
    create: 'Erstellen',
    edit: 'Bearbeiten',
    delete: 'Löschen',
    all: 'Alle',
    own: 'Eigene',
    footnote: '„{own}“ bezeichnet Datensätze, deren Inhaber Sie sind. Objekte, die Sie nicht lesen können, werden ausgeblendet.',
  },
} satisfies Translation['settings'];
