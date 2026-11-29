/** Two-factor authentication: adding titoForce to an authenticator app, and one-time recovery codes. */
export default {
  qrCode: 'QR code for your authenticator app',
  scan: 'Scan this QR code with an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.',
  /** The secret to type into the authenticator app when the QR code can't be scanned. */
  setupKey: 'Setup key',
  copySetupKey: 'Copy setup key',
  setupKeyCopied: 'Setup key copied',
  cantScan: 'Can’t scan the code? Enter this key in your app instead.',
  copyFailed: 'Couldn’t copy. Select the text and copy it instead.',
  recoveryCodes: 'Recovery codes',
  copyCodes: 'Copy codes',
  codesCopied: 'Recovery codes copied',
  download: 'Download',
  storeSafely: 'Each code works once. Store them somewhere safe: they won’t be shown again.',
  /** Field for a 6-digit code from the authenticator app, or a recovery code. */
  codeLabel: 'Authentication code',
  /** The downloaded text file of recovery codes. */
  file: {
    title: 'titoForce recovery codes',
    /** {account}: the user's email address. */
    titleFor: 'titoForce recovery codes for {account}',
    created: 'Created {date}',
    oneUse: 'Each code works once.',
  },
};
