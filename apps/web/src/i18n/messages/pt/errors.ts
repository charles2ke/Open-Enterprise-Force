import type { Translation } from '../../index.ts';

export default {
  network: 'Não foi possível conectar ao servidor do titoForce. Verifique sua conexão e tente novamente.',
  api: {
    unauthenticated: 'Faça login',
    invalid_credentials: 'Email ou senha inválidos',
    rate_limited: 'Muitas solicitações. Aguarde um momento e tente novamente.',
    invalid_password: 'Sua senha atual está incorreta',
    challenge_expired: 'Sua tentativa de login não é mais válida. Entre novamente.',
    invalid_code: 'Esse código não é válido. Verifique seu aplicativo autenticador e tente novamente.',
    unsupported_media_type: 'Envie as solicitações com “Content-Type: application/json”',
    invalid_json: 'O corpo da solicitação não é um JSON válido',
    forbidden: 'Você não tem permissão para fazer isso.',
    not_found: 'O item não foi encontrado ou você não tem acesso a ele.',
    edit_conflict: 'Outra pessoa alterou este registro enquanto você o editava.',
    organization_not_found: 'Não existe uma organização com este ID.',
    organization_mismatch: 'Este endereço pertence a outra organização.',
    organization_suspended: 'Esta organização está suspensa. Entre em contato com o administrador do servidor.',
    organization_unavailable: 'Esta organização está sendo preparada. Tente novamente em instantes.',
    nothing_to_deploy: 'Selecione pelo menos um componente novo ou alterado para implantar.',
    mail_server_error: 'O servidor de email da organização não aceitou a mensagem.',
    email_not_logged: 'O email foi enviado, mas não foi possível registrá-lo.',
    credentials_unreadable: 'Não é mais possível ler os dados de login salvos desta conta. Conecte a conta novamente.',
    secret_key_missing: 'O servidor precisa de uma chave secreta (TITO_SECRET_KEY) para isso. Entre em contato com o administrador do servidor.',
    not_configured: 'Este provedor não está configurado neste servidor.',
    http_error: 'Falha na solicitação',
  },
} satisfies Translation['errors'];
