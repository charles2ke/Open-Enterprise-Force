import type { Translation } from '../../index.ts';

export default {
  qrCode: 'Código QR para su aplicación de autenticación',
  scan: 'Escanee este código QR con una aplicación de autenticación como Google Authenticator, Microsoft Authenticator o 1Password.',
  setupKey: 'Clave de configuración',
  copySetupKey: 'Copiar la clave de configuración',
  setupKeyCopied: 'Clave de configuración copiada',
  cantScan: '¿No puede escanear el código? Introduzca esta clave en su aplicación.',
  copyFailed: 'No se pudo copiar. Seleccione el texto y cópielo manualmente.',
  recoveryCodes: 'Códigos de recuperación',
  copyCodes: 'Copiar códigos',
  codesCopied: 'Códigos de recuperación copiados',
  download: 'Descargar',
  storeSafely: 'Cada código solo funciona una vez. Guárdelos en un lugar seguro: no se volverán a mostrar.',
  codeLabel: 'Código de autenticación',
  file: {
    title: 'Códigos de recuperación de titoForce',
    titleFor: 'Códigos de recuperación de titoForce para {account}',
    created: 'Creados el {date}',
    oneUse: 'Cada código solo funciona una vez.',
  },
} satisfies Translation['mfa'];
