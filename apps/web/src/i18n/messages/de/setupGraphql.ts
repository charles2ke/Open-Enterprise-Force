import type { Translation } from '../../index.ts';

export default {
  title: 'GraphQL-API',
  subtitle: 'Lesen Sie Datensätze, ihre verwandten Datensätze und verknüpfte Tabellen in einer Anfrage. Die API ist schreibgeschützt und antwortet mit dem Zugriff des angemeldeten Benutzers.',
  query: 'Abfrage',
  variables: 'Variablen (JSON)',
  variablesInvalid: 'Variablen müssen ein JSON-Objekt sein.',
  run: 'Abfrage ausführen',
  runHint: 'Strg+Eingabe führt die Abfrage aus.',
  result: 'Ergebnis',
  resultEmpty: 'Führen Sie eine Abfrage aus, um ihr Ergebnis zu sehen.',
  examples: 'Beispiele',
  chooseExample: 'Beispiel laden…',
  example: {
    deals: 'Verkaufschancen mit Accounts und Inhabern',
    accounts: 'Accounts mit ihren Kontakten',
    table: 'Verknüpfte Tabelle {name}',
    schema: 'Alle Stammfelder des Schemas',
  },
  fields: 'Stammfelder',
  fieldsFilter: 'Felder filtern',
  endpoint: 'Endpunkt: {endpoint}',
  endpointHelp:
    'Senden Sie einen JSON-Body mit query und variables, angemeldet wie die Web- und Mobil-Apps. Jedes Objekt hat <object>(id) und <object>_list(filter, q, sort, page, pageSize); jede verknüpfte Tabelle hat table_<apiName>.',
} satisfies Translation['setupGraphql'];
