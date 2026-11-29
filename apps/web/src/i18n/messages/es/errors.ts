import type { Translation } from '../../index.ts';

export default {
  network: 'No se puede conectar con el servidor de titoForce. Compruebe la conexión e inténtelo de nuevo.',
  api: {
    unauthenticated: 'Inicie sesión',
    invalid_credentials: 'Correo electrónico o contraseña no válidos',
    rate_limited: 'Demasiadas solicitudes. Espere un momento e inténtelo de nuevo.',
    invalid_password: 'La contraseña actual no es correcta',
    challenge_expired: 'Su intento de inicio de sesión ya no es válido. Vuelva a iniciar sesión.',
    invalid_code: 'Ese código no es válido. Compruebe su aplicación de autenticación e inténtelo de nuevo.',
    unsupported_media_type: 'Envíe las solicitudes con “Content-Type: application/json”',
    invalid_json: 'El cuerpo de la solicitud no es un JSON válido',
    forbidden: 'No tiene permiso para realizar esta acción.',
    not_found: 'No se ha encontrado el elemento o no tiene acceso a él.',
    edit_conflict: 'Otra persona ha modificado este registro mientras usted lo editaba.',
    organization_not_found: 'No existe ninguna organización con este ID.',
    organization_mismatch: 'Esta dirección pertenece a otra organización.',
    organization_suspended: 'Esta organización está suspendida. Póngase en contacto con el administrador del servidor.',
    organization_unavailable: 'Se está preparando esta organización. Inténtelo de nuevo en unos instantes.',
    nothing_to_deploy: 'Seleccione al menos un componente nuevo o modificado para implementar.',
    mail_server_error: 'El servidor de correo de la organización no aceptó el mensaje.',
    email_not_logged: 'El correo se envió, pero no se pudo registrar.',
    credentials_unreadable: 'Ya no se pueden leer los datos de inicio de sesión guardados de esta cuenta. Vuelva a conectar la cuenta.',
    secret_key_missing: 'El servidor necesita una clave secreta (TITO_SECRET_KEY) para esto. Póngase en contacto con el administrador del servidor.',
    not_configured: 'Este proveedor no está configurado en este servidor.',
    http_error: 'Error en la solicitud',
  },
} satisfies Translation['errors'];
