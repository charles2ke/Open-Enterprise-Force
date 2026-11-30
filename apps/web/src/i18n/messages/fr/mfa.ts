import type { Translation } from '../../index.ts';

export default {
  qrCode: 'Code QR pour votre application d’authentification',
  scan: 'Scannez ce code QR avec une application d’authentification comme Google Authenticator, Microsoft Authenticator ou 1Password.',
  setupKey: 'Clé de configuration',
  copySetupKey: 'Copier la clé de configuration',
  setupKeyCopied: 'Clé de configuration copiée',
  cantScan: 'Impossible de scanner le code ? Saisissez plutôt cette clé dans votre application.',
  copyFailed: 'Impossible de copier. Sélectionnez le texte et copiez-le manuellement.',
  recoveryCodes: 'Codes de récupération',
  copyCodes: 'Copier les codes',
  codesCopied: 'Codes de récupération copiés',
  download: 'Télécharger',
  storeSafely: 'Chaque code ne fonctionne qu’une fois. Conservez-les en lieu sûr : ils ne seront plus affichés.',
  codeLabel: 'Code d’authentification',
  file: {
    title: 'Codes de récupération titoForce',
    titleFor: 'Codes de récupération titoForce pour {account}',
    created: 'Créés le {date}',
    oneUse: 'Chaque code ne fonctionne qu’une fois.',
  },
} satisfies Translation['mfa'];
