import type { Translation } from '../../index.ts';

export default {
  title: 'Dateien',
  upload: 'Hochladen',
  uploadFiles: 'Dateien hochladen',
  empty: 'Noch keine Dateien.',
  emptyEditable: 'Noch keine Dateien. Legen Sie Dateien hier ab oder laden Sie sie hoch.',
  fromActivity: 'aus {activity}',
  delete: '{name} löschen',
  deleteTitle: 'Datei löschen?',
  deleteMessage: '„{name}“ wird endgültig gelöscht.',
  deleted: '„{name}“ gelöscht',
  uploaded: '„{name}“ hochgeladen',
  uploadedCount: { one: '{count} Datei hochgeladen', other: '{count} Dateien hochgeladen' },
  maxSize: 'Bis zu {size} pro Datei.',
  tooLarge: '„{name}“ überschreitet das Limit von {limit}',
} satisfies Translation['recordFiles'];
