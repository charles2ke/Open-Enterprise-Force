import type { Translation } from '../../index.ts';

export default {
  title: 'Archivos',
  upload: 'Subir',
  uploadFiles: 'Subir archivos',
  empty: 'Todavía no hay archivos.',
  emptyEditable: 'Todavía no hay archivos. Arrástrelos hasta aquí o súbalos.',
  fromActivity: 'adjunto a {activity}',
  delete: 'Eliminar {name}',
  deleteTitle: '¿Eliminar el archivo?',
  deleteMessage: '“{name}” se eliminará de forma permanente.',
  deleted: 'Se ha eliminado “{name}”',
  uploaded: 'Se ha subido “{name}”',
  uploadedCount: { one: 'Se ha subido {count} archivo', other: 'Se han subido {count} archivos' },
  maxSize: 'Hasta {size} por archivo.',
  tooLarge: '“{name}” supera el límite de {limit}',
} satisfies Translation['recordFiles'];
