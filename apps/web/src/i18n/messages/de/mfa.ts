import type { Translation } from '../../index.ts';

export default {
  qrCode: 'QR-Code für Ihre Authenticator-App',
  scan: 'Scannen Sie diesen QR-Code mit einer Authenticator-App wie Google Authenticator, Microsoft Authenticator oder 1Password.',
  setupKey: 'Einrichtungsschlüssel',
  copySetupKey: 'Einrichtungsschlüssel kopieren',
  setupKeyCopied: 'Einrichtungsschlüssel kopiert',
  cantScan: 'Der Code lässt sich nicht scannen? Geben Sie stattdessen diesen Schlüssel in Ihrer App ein.',
  copyFailed: 'Kopieren fehlgeschlagen. Markieren Sie den Text und kopieren Sie ihn manuell.',
  recoveryCodes: 'Wiederherstellungscodes',
  copyCodes: 'Codes kopieren',
  codesCopied: 'Wiederherstellungscodes kopiert',
  download: 'Herunterladen',
  storeSafely: 'Jeder Code funktioniert nur einmal. Bewahren Sie die Codes sicher auf, denn sie werden nicht erneut angezeigt.',
  codeLabel: 'Authentifizierungscode',
  file: {
    title: 'titoForce-Wiederherstellungscodes',
    titleFor: 'titoForce-Wiederherstellungscodes für {account}',
    created: 'Erstellt am {date}',
    oneUse: 'Jeder Code funktioniert nur einmal.',
  },
} satisfies Translation['mfa'];
