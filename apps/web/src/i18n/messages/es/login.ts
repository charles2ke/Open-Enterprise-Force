import type { Translation } from '../../index.ts';

export default {
  tagline: 'El CRM agéntico para toda su empresa.',
  intro: 'Una única plataforma basada en metadatos para clientes, trabajo y personas, con agentes de IA integrados.',
  highlights: {
    sales: 'Ventas: prospectos, cuentas, canalización, presupuestos y previsiones',
    service: 'Servicio: casos, conocimiento y SLA',
    work: 'Trabajo: proyectos, tableros, calendarios y cronogramas',
    people: 'Personas: empleados, ausencias, evaluaciones y contratación',
    ai: 'Agentes de IA que actúan con los mismos permisos que usted',
  },
  license: 'Código abierto · AGPL-3.0',

  title: 'Iniciar sesión',
  subtitle: 'Le damos la bienvenida de nuevo. Introduzca su correo electrónico de trabajo y su contraseña.',
  submit: 'Iniciar sesión',

  demo: {
    signInAs: 'Empresa de demostración: iniciar sesión como',
    password: 'Contraseña de demostración: {password}',
  },

  mfa: {
    code: {
      title: 'Autenticación de dos factores',
      intro: 'Introduzca el código de 6 dígitos de su aplicación de autenticación o uno de sus códigos de recuperación.',
    },
    enroll: {
      title: 'Configurar la autenticación de dos factores',
      intro: 'Su rol requiere la autenticación de dos factores. Añada titoForce a su aplicación de autenticación y, a continuación, introduzca el código que muestre.',
    },
    recovery: {
      title: 'Guarde sus códigos de recuperación',
      intro: 'La autenticación de dos factores está configurada. Use uno de estos códigos para iniciar sesión si pierde su aplicación de autenticación.',
    },
    verify: 'Verificar',
    verifyAndSignIn: 'Verificar e iniciar sesión',
    back: 'Volver al inicio de sesión',
  },

  sso: {
    or: 'o',
    signInWith: 'Iniciar sesión con {name}',
    errors: {
      expired: 'Su intento de inicio de sesión único caducó o se inició en otro navegador. Inténtelo de nuevo.',
      denied: 'El proveedor de identidad no le permitió iniciar sesión.',
      failed: 'El inicio de sesión único falló. Inténtelo de nuevo o pida a su administrador que revise la configuración del proveedor.',
      disabled: 'Ese proveedor de inicio de sesión único no está disponible.',
      no_email: 'El proveedor de identidad no compartió su dirección de correo electrónico.',
      unverified_email: 'El proveedor de identidad no ha verificado su dirección de correo electrónico.',
      domain_not_allowed: 'Su dirección de correo electrónico no pertenece a un dominio autorizado para iniciar sesión con este proveedor.',
      not_provisioned: 'Ningún usuario de titoForce tiene su dirección de correo electrónico. Pida a su administrador que le dé acceso.',
      inactive: 'Su usuario de titoForce está desactivado.',
      rate_limited: 'Demasiados intentos de inicio de sesión. Espere un minuto e inténtelo de nuevo.',
    },
  },
} satisfies Translation['login'];
