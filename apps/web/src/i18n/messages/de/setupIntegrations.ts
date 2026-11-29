import type { Translation } from '../../index.ts';

export default {
  title: 'Integrationen',
  subtitle: 'E-Mail, Kalender, Telefonate und Dateien. Anbieter werden über Umgebungsvariablen des Servers konfiguriert.',
  intro: 'Jede Person verbindet unter {link} ihre eigenen Postfächer und Kalender, hinterlegt ihre Telefonnummer und erhält einen Kalenderlink.',
  settingsLink: 'Meine Einstellungen',
  setWith: 'Festgelegt über',
  configured: 'Konfiguriert',
  notConfigured: 'Nicht konfiguriert',

  server: {
    title: 'Server',
    secretKeySet: 'Geheimer Schlüssel festgelegt',
    noSecretKey: 'Kein geheimer Schlüssel',
    publicAddress: 'Öffentliche Adresse',
    publicAddressHelp:
      'Die Anmeldung mit Google und Microsoft, Kalenderlinks und Twilio-Webhooks verwenden diese Adresse. Sie muss daher die Adresse sein, unter der Personen und Anbieter titoForce erreichen.',
    noSecretKeyWarning:
      'Passwörter und Tokens verbundener Konten werden mit einem Schlüssel verschlüsselt, der in der Datenbank gespeichert ist. Legen Sie einen geheimen Schlüssel fest, damit eine Kopie der Datenbank allein sie nicht preisgibt. In der Produktion können Konten erst verbunden werden, wenn er festgelegt ist.',
  },

  relay: {
    title: 'E-Mail-Relay',
    on: 'Personen ohne verbundenes Postfach senden von {from}; Antworten gehen an ihre eigene Adresse.',
    off: 'Ohne Relay können nur Personen, die ein Postfach verbinden, E-Mails aus titoForce senden. E-Mails protokollieren können weiterhin alle.',
  },

  sync: {
    title: 'Synchronisierung und Dateien',
    interval: {
      one: 'Verbundene Konten werden jede Minute synchronisiert. Dateien dürfen jeweils bis zu {size} groß sein.',
      other: 'Verbundene Konten werden alle {count} Minuten synchronisiert. Dateien dürfen jeweils bis zu {size} groß sein.',
    },
    manual: 'Die automatische Synchronisierung ist deaktiviert; Konten werden manuell synchronisiert. Dateien dürfen jeweils bis zu {size} groß sein.',
  },

  google: {
    help: 'Gmail und Google Kalender. Aktivieren Sie in Google Cloud die Gmail API und die Google Calendar API und erstellen Sie einen OAuth-Client vom Typ „Webanwendung“ mit diesem Weiterleitungs-URI:',
    redirect: 'Google-Weiterleitungs-URI',
    verification:
      'titoForce fordert Lesezugriff auf Gmail an, was Google als eingeschränkten Bereich einstuft: Sofern die OAuth-App nicht intern in Ihrem Google Workspace ist, muss Google sie überprüfen, bevor andere Personen eine Verbindung herstellen können.',
  },

  microsoft: {
    help: 'Outlook-E-Mail und -Kalender über Microsoft Graph. Registrieren Sie in Microsoft Entra ID eine App mit einem geheimen Clientschlüssel und diesem Web-Umleitungs-URI:',
    redirect: 'Microsoft-Umleitungs-URI',
    permissions:
      'Delegierte Berechtigungen: User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite und offline_access. Sofern TITO_MICROSOFT_TENANT nicht auf Ihre Mandanten-ID gesetzt ist, muss die App Konten in einem beliebigen Organisationsverzeichnis akzeptieren.',
  },

  twilio: {
    title: 'Telefonate mit Twilio',
    on: 'Anrufe gehen von {number} aus. Click-to-Call ruft zuerst das eigene Telefon der Person an; sobald sie die 1 drückt, verbindet Twilio sie mit dem Kunden. Anrufe an die Nummer klingeln beim Inhaber des Datensatzes der anrufenden Person; Anrufe von Unbekannten und für Inhaber ohne Telefonnummer gehen an den ersten Administrator.',
    off: 'Click-to-Call und Protokollierung eingehender Anrufe. Ohne Twilio protokollieren alle ihre Anrufe manuell.',
    webhook: 'Webhook „A call comes in“ der Nummer (HTTP POST)',
    webhookLabel: 'Twilio-Sprach-Webhook',
    signature: 'titoForce legt die Status-Callbacks für jeden Anruf selbst fest. Anfragen werden anhand der Twilio-Signatur geprüft, die die öffentliche Adresse einschließt.',
  },

  accounts: {
    title: 'Verbundene Konten',
    empty: 'Bisher hat niemand ein Postfach oder einen Kalender verbunden.',
    table: 'Verbundene Konten nach Anbieter',
    provider: 'Anbieter',
    accounts: 'Konten',
    failing: 'Mit Synchronisierungsfehlern',
  },
} satisfies Translation['setupIntegrations'];
