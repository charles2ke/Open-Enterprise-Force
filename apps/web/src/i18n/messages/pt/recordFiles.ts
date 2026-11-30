import type { Translation } from '../../index.ts';

export default {
  title: 'Arquivos',
  upload: 'Carregar',
  uploadFiles: 'Carregar arquivos',
  empty: 'Nenhum arquivo ainda.',
  emptyEditable: 'Nenhum arquivo ainda. Solte arquivos aqui ou carregue-os.',
  fromActivity: 'anexado a {activity}',
  delete: 'Excluir {name}',
  deleteTitle: 'Excluir arquivo?',
  deleteMessage: 'O arquivo “{name}” será excluído permanentemente.',
  deleted: 'Arquivo “{name}” excluído',
  uploaded: 'Arquivo “{name}” carregado',
  uploadedCount: { one: '{count} arquivo carregado', other: '{count} arquivos carregados' },
  maxSize: 'Até {size} por arquivo.',
  tooLarge: '“{name}” excede o limite de {limit}',
} satisfies Translation['recordFiles'];
