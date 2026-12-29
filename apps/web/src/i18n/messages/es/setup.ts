import type { Translation } from '../../index.ts';

export default {
  title: 'Configuración',
  nav: {
    groups: {
      dataModel: 'Modelo de datos',
      usersAccess: 'Usuarios y acceso',
      experience: 'Experiencia',
      integrations: 'Integraciones',
      automation: 'Automatización',
      ai: 'IA',
      environments: 'Entornos',
    },
    objects: 'Objetos y campos',
    users: 'Usuarios',
    roles: 'Roles y permisos',
    sharing: 'Reglas de uso compartido',
    sso: 'Inicio de sesión único',
    apps: 'Aplicaciones',
    translations: 'Traducciones',
    currencies: 'Monedas',
    integrations: 'Correo, calendario y teléfono',
    emailTemplates: 'Plantillas de correo',
    sharedInboxes: 'Bandejas compartidas',
    automations: 'Automatizaciones',
    approvalProcesses: 'Procesos de aprobación',
    runs: 'Historial de ejecuciones',
    agents: 'Agentes',
    sandboxes: 'Sandboxes',
    joinedTables: 'Tablas combinadas',
    graphql: 'API GraphQL',
  },
  noAccess: {
    title: 'No tiene acceso a esta área',
    message: 'Esta parte de Configuración requiere permisos adicionales. Si los necesita, pida a un administrador que actualice su rol.',
  },
} satisfies Translation['setup'];
