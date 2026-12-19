import type { Translation } from '../../index.ts';

export default {
  title: 'API GraphQL',
  subtitle: 'Lea registros, sus registros relacionados y tablas combinadas en una sola solicitud. La API es de solo lectura y responde con el acceso del usuario que ha iniciado sesión.',
  query: 'Consulta',
  variables: 'Variables (JSON)',
  variablesInvalid: 'Las variables deben ser un objeto JSON.',
  run: 'Ejecutar consulta',
  runHint: 'Ctrl+Intro ejecuta la consulta.',
  result: 'Resultado',
  resultEmpty: 'Ejecute una consulta para ver su resultado.',
  examples: 'Ejemplos',
  chooseExample: 'Cargar un ejemplo…',
  example: {
    deals: 'Oportunidades con sus cuentas y propietarios',
    accounts: 'Cuentas con sus contactos',
    table: 'Tabla combinada {name}',
    schema: 'Todos los campos raíz del esquema',
  },
  fields: 'Campos raíz',
  fieldsFilter: 'Filtrar campos',
  endpoint: 'Endpoint: {endpoint}',
  endpointHelp:
    'Envíe un cuerpo JSON con query y variables, con la sesión iniciada como en las apps web y móvil. Cada objeto tiene <object>(id) y <object>_list(filter, q, sort, page, pageSize); cada tabla combinada tiene table_<apiName>.',
} satisfies Translation['setupGraphql'];
