import type { Translation } from '../../index.ts';

export default {
  title: 'Permissões de campo',
  help: 'Os campos são editáveis, a menos que você os limite aqui; os campos confidenciais ficam ocultos, a menos que a função possa vê-los. Somente os objetos que a função pode ler são listados.',
  setupAccess: 'As funções com acesso à Configuração podem ver e editar todos os campos.',
  filterLabel: 'Filtrar objetos e campos',
  filterPlaceholder: 'Filtrar objetos e campos…',
  noMatches: 'Nenhum objeto ou campo corresponde ao filtro',
  empty: {
    title: 'Nenhum objeto para mostrar',
    text: 'Primeiro, dê à função acesso de leitura a um objeto.',
  },
  access: {
    edit: 'Editável',
    read: 'Somente leitura',
    none: 'Oculto',
  },
  fieldAccess: 'Acesso a {field}',
  summary: {
    hidden: { one: '{count} oculto', other: '{count} ocultos' },
    readOnly: { other: '{count} somente leitura' },
    allEditable: 'Todos os campos editáveis',
  },
  reset: 'Redefinir as permissões de campo de {object}',
  noFields: 'Este objeto não tem campos.',
  showing: { other: 'Mostrando {shown} de {count} campos.' },
  sensitive: 'Confidencial',
  formula: 'Fórmula',
  rollup: 'Totalização',
  calculatedHint: 'Os campos calculados nunca são editáveis.',
  notes: {
    nameAndRequired: 'Faz parte do nome do registro e é obrigatório para criar {objects}, por isso deve continuar editável.',
    required: 'É obrigatório para criar {objects}, por isso deve continuar editável.',
    inName: 'Faz parte do nome do registro, por isso não pode ser oculto.',
    requiredNotReadOnly: 'É obrigatório para criar {objects}, por isso não pode ser somente leitura.',
  },
} satisfies Translation['setupFieldPermissions'];
