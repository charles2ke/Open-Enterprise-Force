import type { Translation } from '../../index.ts';

export default {
  title: 'API GraphQL',
  subtitle: 'Leia registros, seus registros relacionados e tabelas combinadas em uma única solicitação. A API é somente leitura e responde com o acesso do usuário conectado.',
  query: 'Consulta',
  variables: 'Variáveis (JSON)',
  variablesInvalid: 'As variáveis devem ser um objeto JSON.',
  run: 'Executar consulta',
  runHint: 'Ctrl+Enter executa a consulta.',
  result: 'Resultado',
  resultEmpty: 'Execute uma consulta para ver o resultado.',
  examples: 'Exemplos',
  chooseExample: 'Carregar um exemplo…',
  example: {
    deals: 'Oportunidades com suas contas e proprietários',
    accounts: 'Contas com seus contatos',
    table: 'Tabela combinada {name}',
    schema: 'Todos os campos raiz do esquema',
  },
  fields: 'Campos raiz',
  fieldsFilter: 'Filtrar campos',
  endpoint: 'Endpoint: {endpoint}',
  endpointHelp:
    'Envie um corpo JSON com query e variables, conectado como os apps web e móvel. Cada objeto tem <object>(id) e <object>_list(filter, q, sort, page, pageSize); cada tabela combinada tem table_<apiName>.',
} satisfies Translation['setupGraphql'];
