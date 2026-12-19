/** Setup › GraphQL API: an explorer for the read-only GraphQL API over objects and joined tables. */
export default {
  title: 'GraphQL API',
  subtitle: 'Read records, their related records and joined tables in one request. The API is read-only and answers with the signed-in user’s access.',
  /** Label of the query editor. */
  query: 'Query',
  /** Label of the JSON variables editor. */
  variables: 'Variables (JSON)',
  variablesInvalid: 'Variables must be a JSON object.',
  run: 'Run query',
  /** Hint next to the run button. */
  runHint: 'Ctrl+Enter runs the query.',
  result: 'Result',
  resultEmpty: 'Run a query to see its result.',
  /** Select of example queries. */
  examples: 'Examples',
  chooseExample: 'Load an example…',
  example: {
    deals: 'Opportunities with their accounts and owners',
    accounts: 'Accounts with their contacts',
    table: 'Joined table {name}',
    schema: 'Every root field of the schema',
  },
  /** Heading of the list of root fields. */
  fields: 'Root fields',
  fieldsFilter: 'Filter fields',
  /** Shows how to call the API from other systems. {endpoint} is the URL. */
  endpoint: 'Endpoint: {endpoint}',
  endpointHelp:
    'Send a JSON body with query and variables, signed in like the web and mobile apps are. Each object has <object>(id) and <object>_list(filter, q, sort, page, pageSize); each joined table has table_<apiName>.',
};
