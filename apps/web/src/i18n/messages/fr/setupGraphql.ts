import type { Translation } from '../../index.ts';

export default {
  title: 'API GraphQL',
  subtitle: 'Lisez des enregistrements, leurs enregistrements liés et des tables jointes en une seule requête. L’API est en lecture seule et répond avec l’accès de l’utilisateur connecté.',
  query: 'Requête',
  variables: 'Variables (JSON)',
  variablesInvalid: 'Les variables doivent être un objet JSON.',
  run: 'Exécuter la requête',
  runHint: 'Ctrl+Entrée exécute la requête.',
  result: 'Résultat',
  resultEmpty: 'Exécutez une requête pour voir son résultat.',
  examples: 'Exemples',
  chooseExample: 'Charger un exemple…',
  example: {
    deals: 'Opportunités avec leurs comptes et propriétaires',
    accounts: 'Comptes avec leurs contacts',
    table: 'Table jointe {name}',
    schema: 'Tous les champs racine du schéma',
  },
  fields: 'Champs racine',
  fieldsFilter: 'Filtrer les champs',
  endpoint: 'Point de terminaison : {endpoint}',
  endpointHelp:
    'Envoyez un corps JSON avec query et variables, connecté comme les applications web et mobiles. Chaque objet a <object>(id) et <object>_list(filter, q, sort, page, pageSize) ; chaque table jointe a table_<apiName>.',
} satisfies Translation['setupGraphql'];
