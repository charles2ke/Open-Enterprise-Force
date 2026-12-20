import type { Translation } from '../../index.ts';

export default {
  title: 'Mi configuración',

  profile: {
    title: 'Perfil',
    jobTitle: 'Cargo',
    adminHint: 'Edite nombres, cargos y roles en {link}.',
    usersLink: 'Configuración › Usuarios',
    askAdmin: 'Pida a un administrador que cambie su nombre, cargo o rol.',
  },

  password: {
    title: 'Cambiar contraseña',
    current: 'Contraseña actual',
    new: 'Nueva contraseña',
    help: 'Al menos 8 caracteres.',
    confirm: 'Confirmar nueva contraseña',
    mismatch: 'Las contraseñas no coinciden',
    submit: 'Actualizar contraseña',
    changed: 'Contraseña cambiada. Se han cerrado sus otras sesiones.',
    ssoOnly: 'Usted inicia sesión mediante inicio de sesión único, por lo que no tiene ninguna contraseña de titoForce que cambiar.',
  },

  mfa: {
    title: 'Autenticación de dos factores',
    on: 'Activada',
    off: 'Desactivada',
    ssoOnly: 'Usted inicia sesión mediante inicio de sesión único, por lo que su proveedor de identidad gestiona la autenticación de dos factores.',
    turnedOnAt: 'Activada el {date}',
    codesLeft: { one: 'Queda {count} código de recuperación', other: 'Quedan {count} códigos de recuperación' },
    lowCodes: {
      one: 'Queda {count} código de recuperación. Genere códigos nuevos para poder seguir iniciando sesión si pierde su aplicación de autenticación.',
      other: 'Quedan {count} códigos de recuperación. Genere códigos nuevos para poder seguir iniciando sesión si pierde su aplicación de autenticación.',
    },
    newCodes: 'Nuevos códigos de recuperación',
    turnOff: 'Desactivar',
    required: 'Su rol requiere la autenticación de dos factores.',
    intro: 'Proteja su cuenta con un código de una aplicación de autenticación al iniciar sesión con su contraseña.',
    requiredSetup: 'Su rol requiere la autenticación de dos factores. Configúrela ahora o se le pedirá que lo haga en su próximo inicio de sesión.',
    setUp: 'Configurar la autenticación de dos factores',
    anyCodeHelp: 'El código de 6 dígitos de su aplicación de autenticación o un código de recuperación.',
    appCodeHelp: 'El código de 6 dígitos que su aplicación muestra para titoForce.',
    turnOn: 'Activar',
    turnedOn: 'La autenticación de dos factores está activada',
    turnedOnDetail: 'La autenticación de dos factores está activada. Se cerraron sus sesiones en los demás dispositivos. Si pierde su aplicación de autenticación, inicie sesión con uno de estos códigos de recuperación.',
    newCodesIntro: 'Sus códigos de recuperación actuales dejarán de funcionar.',
    generateCodes: 'Generar códigos',
    newCodesDone: 'Estos son sus nuevos códigos de recuperación. Los anteriores ya no funcionan.',
    turnOffTitle: 'Desactivar la autenticación de dos factores',
    turnOffIntro: 'Iniciará sesión solo con su contraseña y sus códigos de recuperación dejarán de funcionar.',
    turnedOff: 'La autenticación de dos factores está desactivada',
  },

  appearance: {
    title: 'Apariencia',
    solid: 'Usar fondos opacos en lugar de vidrio translúcido en este navegador',
  },

  language: {
    title: 'Idioma',
    help: 'El idioma de titoForce en todos los dispositivos en los que inicie sesión. Las etiquetas que sus administradores no hayan traducido se muestran en inglés.',
    browserDefault: 'Idioma del navegador ({language})',
  },

  defaultApp: {
    title: 'Aplicación predeterminada',
    help: 'La aplicación que se abre al iniciar sesión. También se actualiza al cambiar de aplicación desde el selector de aplicaciones (se guarda en este navegador).',
    changed: '{app} es ahora su aplicación predeterminada',
  },

  ai: {
    title: 'Proveedor de IA',
    connected: 'Conectado',
    offline: 'Modo sin conexión',
    openai: 'Compatible con OpenAI',
    rulesEngine: 'Motor de reglas integrado',
    endpoint: 'Las llamadas al modelo van a {host}.',
    configuredBy: 'Un administrador configura el proveedor mediante variables de entorno del servidor.',
  },

  access: {
    title: 'Su acceso',
    capabilities: {
      setup: 'Administrar la configuración',
      manageAutomations: 'Gestionar automatizaciones, informes y paneles',
      manageAgents: 'Gestionar agentes de IA',
      viewSensitive: 'Ver campos confidenciales',
      requireMfa: 'Autenticación de dos factores obligatoria',
    },
    read: 'Leer',
    create: 'Crear',
    edit: 'Editar',
    delete: 'Eliminar',
    all: 'Todos',
    own: 'Propios',
    footnote: '“{own}” se refiere a los registros de los que usted es propietario. Los objetos que no puede leer están ocultos.',
  },
} satisfies Translation['settings'];
