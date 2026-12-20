import type { Translation } from '../../index.ts';

export default {
  title: 'Minhas configurações',

  profile: {
    title: 'Perfil',
    jobTitle: 'Cargo',
    adminHint: 'Edite nomes, cargos e funções em {link}.',
    usersLink: 'Configuração › Usuários',
    askAdmin: 'Peça a um administrador para alterar seu nome, cargo ou função.',
  },

  password: {
    title: 'Alterar senha',
    current: 'Senha atual',
    new: 'Nova senha',
    help: 'Pelo menos 8 caracteres.',
    confirm: 'Confirme a nova senha',
    mismatch: 'As senhas não coincidem',
    submit: 'Atualizar senha',
    changed: 'Senha alterada. Suas outras sessões foram encerradas.',
    ssoOnly: 'Você entra com login único, então não tem uma senha do titoForce para alterar.',
  },

  mfa: {
    title: 'Autenticação de dois fatores',
    on: 'Ativada',
    off: 'Desativada',
    ssoOnly: 'Você entra com login único, então seu provedor de identidade cuida da autenticação de dois fatores.',
    turnedOnAt: 'Ativada em {date}',
    codesLeft: { one: 'Resta {count} código de recuperação', other: 'Restam {count} códigos de recuperação' },
    lowCodes: {
      one: 'Resta {count} código de recuperação. Gere novos códigos para continuar conseguindo entrar se perder seu aplicativo autenticador.',
      other: 'Restam {count} códigos de recuperação. Gere novos códigos para continuar conseguindo entrar se perder seu aplicativo autenticador.',
    },
    newCodes: 'Novos códigos de recuperação',
    turnOff: 'Desativar',
    required: 'Sua função exige autenticação de dois fatores.',
    intro: 'Proteja sua conta com um código de um aplicativo autenticador ao entrar com sua senha.',
    requiredSetup: 'Sua função exige autenticação de dois fatores. Configure agora ou isso será solicitado no seu próximo login.',
    setUp: 'Configurar a autenticação de dois fatores',
    anyCodeHelp: 'O código de 6 dígitos do seu aplicativo autenticador ou um código de recuperação.',
    appCodeHelp: 'O código de 6 dígitos que seu aplicativo mostra para o titoForce.',
    turnOn: 'Ativar',
    turnedOn: 'A autenticação de dois fatores está ativada',
    turnedOnDetail: 'A autenticação de dois fatores está ativada. Suas sessões nos outros dispositivos foram encerradas. Se perder seu aplicativo autenticador, entre com um destes códigos de recuperação.',
    newCodesIntro: 'Seus códigos de recuperação atuais deixarão de funcionar.',
    generateCodes: 'Gerar códigos',
    newCodesDone: 'Aqui estão seus novos códigos de recuperação. Os antigos não funcionam mais.',
    turnOffTitle: 'Desativar a autenticação de dois fatores',
    turnOffIntro: 'Você vai entrar apenas com sua senha, e seus códigos de recuperação deixarão de funcionar.',
    turnedOff: 'A autenticação de dois fatores está desativada',
  },

  appearance: {
    title: 'Aparência',
    solid: 'Usar fundos opacos em vez de vidro translúcido neste navegador',
  },

  language: {
    title: 'Idioma',
    help: 'O idioma do titoForce em todos os dispositivos em que você faz login. Os rótulos que seus administradores não traduziram continuam em inglês.',
    browserDefault: 'Idioma do navegador ({language})',
  },

  defaultApp: {
    title: 'Aplicativo padrão',
    help: 'Onde você chega depois de fazer login. Trocar de aplicativo pelo seletor de aplicativos também atualiza esta opção (salva neste navegador).',
    changed: '{app} agora é seu aplicativo padrão',
  },

  ai: {
    title: 'Provedor de IA',
    connected: 'Conectado',
    offline: 'Modo offline',
    openai: 'Compatível com OpenAI',
    rulesEngine: 'Mecanismo de regras integrado',
    endpoint: 'As chamadas ao modelo vão para {host}.',
    configuredBy: 'O provedor é configurado por um administrador por meio de variáveis de ambiente do servidor.',
  },

  access: {
    title: 'Seu acesso',
    capabilities: {
      setup: 'Administrar a configuração',
      manageAutomations: 'Gerenciar automações, relatórios e painéis',
      manageAgents: 'Gerenciar agentes de IA',
      viewSensitive: 'Ver campos confidenciais',
      requireMfa: 'Autenticação de dois fatores obrigatória',
    },
    read: 'Ler',
    create: 'Criar',
    edit: 'Editar',
    delete: 'Excluir',
    all: 'Todos',
    own: 'Próprios',
    footnote: '“{own}” significa os registros dos quais você é proprietário. Os objetos que você não pode ler ficam ocultos.',
  },
} satisfies Translation['settings'];
