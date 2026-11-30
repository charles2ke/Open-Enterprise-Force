import type { Translation } from '../../index.ts';

export default {
  title: 'Fichiers',
  upload: 'Importer',
  uploadFiles: 'Importer des fichiers',
  empty: 'Aucun fichier pour le moment.',
  emptyEditable: 'Aucun fichier pour le moment. Déposez des fichiers ici ou importez-les.',
  fromActivity: 'joint à {activity}',
  delete: 'Supprimer {name}',
  deleteTitle: 'Supprimer le fichier ?',
  deleteMessage: 'Le fichier « {name} » sera définitivement supprimé.',
  deleted: 'Fichier « {name} » supprimé',
  uploaded: 'Fichier « {name} » importé',
  uploadedCount: { one: '{count} fichier importé', other: '{count} fichiers importés' },
  maxSize: 'Jusqu’à {size} par fichier.',
  tooLarge: '« {name} » dépasse la limite de {limit}',
} satisfies Translation['recordFiles'];
