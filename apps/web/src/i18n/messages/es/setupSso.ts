import type { Translation } from '../../index.ts';

export default {
  title: 'Inicio de sesión único',
  subtitle:
    'Permita que las personas inicien sesión a través del proveedor de identidad de su organización, con OpenID Connect o SAML 2.0. En la página de inicio de sesión, hacen clic en “Iniciar sesión con” seguido del nombre del proveedor. La dirección de correo electrónico verificada por el proveedor de identidad debe coincidir con un usuario activo, salvo que el proveedor cree usuarios en el primer inicio de sesión. El proveedor de identidad se encarga de la autenticación multifactor en estos inicios de sesión. No se admite el cierre de sesión único.',
  newProvider: 'Nuevo proveedor',
  baseUrlHint: 'Las direcciones de los proveedores empiezan por {baseUrl}. Si las personas o el proveedor de identidad acceden a titoForce mediante otra dirección, configure TITO_PUBLIC_URL en el servidor.',
  edit: 'Editar {name}',
  delete: 'Eliminar {name}',

  empty: {
    title: 'Todavía no hay proveedores de inicio de sesión único',
    text: 'Conecte un proveedor de identidad como Okta, Microsoft Entra ID o Google Workspace.',
    action: 'Añada su primer proveedor',
  },

  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'Para la mayoría de los proveedores de identidad, como Okta, Microsoft Entra ID, Google Workspace o Auth0.',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'Para proveedores de identidad que solo ofrecen SAML, como AD FS.',
    },
  },

  urls: {
    redirect: 'URI de redirección',
    acs: 'URL de ACS',
    entityId: 'ID de entidad',
    metadata: 'URL de metadatos',
  },

  copy: {
    label: 'Copiar {label}',
    copied: 'Copiado al portapapeles: {label}',
    failed: 'No se ha podido copiar. Seleccione el texto y cópielo manualmente.',
  },

  fields: {
    id: 'ID',
    issuer: 'URL del emisor',
    clientId: 'ID de cliente',
    clientSecret: 'Secreto de cliente',
    scopes: 'Ámbitos',
    tokenAuth: 'Autenticación en el punto de conexión de token',
    entryPoint: 'URL de inicio de sesión único',
    idpIssuer: 'Emisor del proveedor de identidad',
    cert: 'Certificado de firma',
    spEntityId: 'ID de entidad del proveedor de servicios',
    emailAttribute: 'Atributo de correo electrónico',
    nameAttribute: 'Atributo de nombre',
    defaultRole: 'Rol predeterminado',
    allowedDomains: 'Dominios de correo electrónico permitidos',
  },

  tokenAuthMethods: {
    basic: 'Básica (client_secret_basic)',
    post: 'Cuerpo de la solicitud POST (client_secret_post)',
  },

  form: {
    newTitle: 'Nuevo proveedor de inicio de sesión único',
    typeLocked: 'El tipo de un proveedor no se puede cambiar.',
    nameHelp: 'Aparece en la página de inicio de sesión como “Iniciar sesión con {name}”.',
    idHelp: 'Forma parte de las direcciones de abajo. No se puede cambiar más adelante.',
    idLocked: 'El ID de un proveedor no se puede cambiar.',
    idInvalid: 'Use entre 2 y 40 letras minúsculas, números y guiones, empezando por una letra.',
    idTaken: 'Ya existe un proveedor con este ID.',
    enabledHelp: 'Los proveedores deshabilitados no aparecen en la página de inicio de sesión y no se pueden usar para iniciar sesión.',
    addresses: {
      title: 'Direcciones que debe registrar',
      oidc: 'Añada este URI de redirección a la aplicación que registre en el proveedor de identidad.',
      saml: 'Proporcione estas direcciones al proveedor de identidad o deje que las lea desde la URL de metadatos.',
    },
    oidc: {
      title: 'Configuración de OpenID Connect',
      issuerHelp: 'La dirección https:// del proveedor de identidad, sin /.well-known/openid-configuration.',
      secretHelp: 'Configure TITO_SECRET_KEY en el servidor para cifrar los secretos de cliente en la base de datos.',
      secretHelpPublic: 'Déjelo en blanco si se trata de un cliente público. Configure TITO_SECRET_KEY en el servidor para cifrar los secretos de cliente en la base de datos.',
      secretStored: 'Guardado (déjelo en blanco para conservarlo)',
      removeSecret: 'Eliminar el secreto guardado',
      scopesHelp: 'Separados por espacios. El ámbito openid se incluye siempre.',
      tokenAuthHelp: 'Cómo envía titoForce el secreto de cliente al proveedor de identidad.',
    },
    saml: {
      title: 'Configuración de SAML 2.0',
      entryPointHelp: 'La dirección https:// que recibe las solicitudes de inicio de sesión (enlace HTTP-Redirect).',
      idpIssuerHelp: 'El ID de entidad del proveedor de identidad. Déjelo en blanco para omitir la comprobación del emisor.',
      certHelp: 'El certificado de firma del proveedor de identidad, en formato PEM.',
      spEntityIdHelp: 'Déjelo en blanco para usar la URL de metadatos.',
      emailAttributeHelp: 'Déjelo en blanco si el NameID es la dirección de correo electrónico.',
      nameAttributeHelp: 'Déjelo en blanco para usar uno habitual, como displayName.',
    },
    access: {
      title: 'Quién puede iniciar sesión',
      jit: 'Crear usuarios en el primer inicio de sesión',
      jitOn: 'Las personas cuya dirección de correo electrónico aún no coincida con ningún usuario obtienen un usuario nuevo con el rol predeterminado.',
      jitOff: 'Solo pueden iniciar sesión los usuarios activos que ya existen. Su dirección de correo electrónico debe coincidir con la del proveedor de identidad.',
      defaultRoleHelp: 'El rol que reciben los usuarios nuevos. No se pueden usar roles con acceso a Configuración.',
      chooseRole: 'Elija un rol…',
      allowedDomainsHelp: 'Uno por línea o separados por comas. Déjelo en blanco para permitir cualquier dominio.',
    },
    problems: {
      name: 'Introduzca un nombre.',
      id: 'Introduzca un ID.',
      fixId: 'Corrija el ID.',
      issuer: 'Introduzca la URL del emisor.',
      clientId: 'Introduzca el ID de cliente.',
      entryPoint: 'Introduzca la URL de inicio de sesión único.',
      cert: 'Pegue el certificado de firma.',
      defaultRole: 'Elija el rol predeterminado.',
    },
  },

  card: {
    enabledLabel: '{name}: habilitado',
    register: 'Registro en el proveedor de identidad',
    secretStored: 'Guardado',
    secretNone: 'Ninguno',
    issuerNotChecked: 'Sin comprobar',
    newUsers: 'Usuarios nuevos',
    createsUsers: 'Crea usuarios con el rol {role}',
    existingOnly: 'Solo pueden iniciar sesión los usuarios que ya existen',
    anyDomain: 'Cualquier dominio',
    noRole: 'ninguno',
  },

  toasts: {
    added: 'Se ha añadido el proveedor {name}',
    saved: 'Se ha guardado el proveedor {name}',
    deleted: 'Se ha eliminado el proveedor {name}',
    enabled: 'Se ha habilitado el proveedor {name}',
    disabled: 'Se ha deshabilitado el proveedor {name}',
  },

  deleteDialog: {
    title: '¿Eliminar {name}?',
    message: 'Las personas ya no podrán iniciar sesión con {name}. Sus usuarios se conservan, pero quienes no tengan contraseña no podrán iniciar sesión hasta que se les asigne una.',
    confirm: 'Eliminar proveedor',
  },
} satisfies Translation['setupSso'];
