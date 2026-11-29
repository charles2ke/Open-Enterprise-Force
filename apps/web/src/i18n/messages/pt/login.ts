import type { Translation } from '../../index.ts';

export default {
  tagline: 'O CRM agêntico para toda a sua empresa.',
  intro: 'Uma plataforma orientada por metadados para clientes, trabalho e pessoas, com agentes de IA integrados.',
  highlights: {
    sales: 'Vendas: leads, contas, pipeline, cotações e previsões',
    service: 'Atendimento: casos, conhecimento e SLAs',
    work: 'Trabalho: projetos, quadros, calendários e linhas do tempo',
    people: 'Pessoas: funcionários, folgas, avaliações e contratações',
    ai: 'Agentes de IA que agem com as mesmas permissões que você',
  },
  license: 'Código aberto · AGPL-3.0',

  title: 'Entrar',
  subtitle: 'Que bom ter você de volta. Informe seu email corporativo e sua senha.',
  submit: 'Entrar',

  demo: {
    signInAs: 'Empresa de demonstração: entrar como',
    password: 'Senha de demonstração: {password}',
  },

  mfa: {
    code: {
      title: 'Autenticação de dois fatores',
      intro: 'Informe o código de 6 dígitos do seu aplicativo autenticador ou um dos seus códigos de recuperação.',
    },
    enroll: {
      title: 'Configurar a autenticação de dois fatores',
      intro: 'Sua função exige autenticação de dois fatores. Adicione o titoForce ao seu aplicativo autenticador e informe o código que ele mostrar.',
    },
    recovery: {
      title: 'Guarde seus códigos de recuperação',
      intro: 'A autenticação de dois fatores está configurada. Use um destes códigos para entrar se você perder seu aplicativo autenticador.',
    },
    verify: 'Verificar',
    verifyAndSignIn: 'Verificar e entrar',
    back: 'Voltar para o login',
  },

  sso: {
    or: 'ou',
    signInWith: 'Entrar com {name}',
    errors: {
      expired: 'Sua tentativa de login único expirou ou foi iniciada em outro navegador. Tente novamente.',
      denied: 'O provedor de identidade recusou o seu login.',
      failed: 'O login único falhou. Tente novamente ou peça ao seu administrador para verificar as configurações do provedor.',
      disabled: 'Esse provedor de login único não está disponível.',
      no_email: 'O provedor de identidade não compartilhou seu endereço de email.',
      unverified_email: 'O provedor de identidade não verificou seu endereço de email.',
      domain_not_allowed: 'Seu endereço de email não pertence a um domínio autorizado a entrar com este provedor.',
      not_provisioned: 'Nenhum usuário do titoForce tem seu endereço de email. Peça ao seu administrador para adicionar você.',
      inactive: 'Seu usuário do titoForce está desativado.',
      rate_limited: 'Muitas tentativas de login. Aguarde um minuto e tente novamente.',
    },
  },
} satisfies Translation['login'];
