import { plural } from '../../plural.ts';

/** Files attached to a record. */
export default {
  /** Title of the card listing the record's files, and accessible name of the list. */
  title: 'Files',
  /** Button: upload files to the record. */
  upload: 'Upload',
  /** Accessible name of the file picker. */
  uploadFiles: 'Upload files',
  empty: 'No files yet.',
  /** Shown to users who can add files. */
  emptyEditable: 'No files yet. Drop files here or upload them.',
  /** Where a file comes from; {activity} is a link to the email it was attached to (its subject). */
  fromActivity: 'from {activity}',
  /** Accessible name of the delete button; {name} is the file name. */
  delete: 'Delete {name}',
  deleteTitle: 'Delete file?',
  /** {name} is the file name. */
  deleteMessage: '“{name}” will be permanently deleted.',
  /** {name} is the file name. */
  deleted: '“{name}” deleted',
  /** {name} is the file name. */
  uploaded: '“{name}” uploaded',
  uploadedCount: plural({ one: '{count} file uploaded', other: '{count} files uploaded' }),
  /** {size} is the largest file size allowed, e.g. "25 MB". */
  maxSize: 'Up to {size} per file.',
  /** Also shown when attaching files to an email. {name} is the file name and {limit} the largest size allowed, e.g. "25 MB". */
  tooLarge: '“{name}” is larger than the {limit} limit',
};
