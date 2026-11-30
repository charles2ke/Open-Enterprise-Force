import type { Translation } from '../../index.ts';

export default {
  qrCode: 'Código QR para o seu aplicativo autenticador',
  scan: 'Escaneie este código QR com um aplicativo autenticador, como Google Authenticator, Microsoft Authenticator ou 1Password.',
  setupKey: 'Chave de configuração',
  copySetupKey: 'Copiar chave de configuração',
  setupKeyCopied: 'Chave de configuração copiada',
  cantScan: 'Não consegue escanear o código? Digite esta chave no seu aplicativo.',
  copyFailed: 'Não foi possível copiar. Selecione o texto e copie-o manualmente.',
  recoveryCodes: 'Códigos de recuperação',
  copyCodes: 'Copiar códigos',
  codesCopied: 'Códigos de recuperação copiados',
  download: 'Baixar',
  storeSafely: 'Cada código funciona uma única vez. Guarde-os em um lugar seguro: eles não serão mostrados novamente.',
  codeLabel: 'Código de autenticação',
  file: {
    title: 'Códigos de recuperação do titoForce',
    titleFor: 'Códigos de recuperação do titoForce para {account}',
    created: 'Criados em {date}',
    oneUse: 'Cada código funciona uma única vez.',
  },
} satisfies Translation['mfa'];
