import { plural } from '../../plural.ts';

/** Setup › Roles › field permissions: which fields each role can see and edit. */
export default {
  /** Section heading in the role editor. */
  title: 'Field permissions',
  help: 'Fields are editable unless you limit them here; sensitive fields are hidden unless the role can view them. Only objects the role can read are listed.',
  /** “Setup” is the administration area. */
  setupAccess: 'Roles with Setup access can see and edit every field.',
  /** Accessible name of the search box. */
  filterLabel: 'Filter objects and fields',
  filterPlaceholder: 'Filter objects and fields…',
  noMatches: 'No objects or fields match your filter',
  /** Shown when the role can't read any object. */
  empty: {
    title: 'No objects to show',
    text: 'Give the role read access to an object first.',
  },
  /** What the role can do with a field (dropdown choices). */
  access: {
    /** The role can see and change the field. */
    edit: 'Edit',
    read: 'Read only',
    /** The role doesn't see the field at all. */
    none: 'Hidden',
  },
  /** Accessible name of a field's access dropdown; {field} is the field name. */
  fieldAccess: '{field} access',
  /** Summary next to each object; the parts are joined with “ · ”, e.g. “2 hidden · 1 read only”. */
  summary: {
    /** Number of fields hidden from the role. */
    hidden: plural({ other: '{count} hidden' }),
    /** Number of fields the role can only read. */
    readOnly: plural({ other: '{count} read only' }),
    allEditable: 'All fields editable',
  },
  /** Accessible name of a button; {object} is the object name. */
  reset: 'Reset field permissions for {object}',
  noFields: 'This object has no fields.',
  /** Shown while filtering: {shown} matching fields out of the object's {count} fields. */
  showing: plural({ other: 'Showing {shown} of {count} fields.' }),
  /** Badge: the field holds sensitive data. */
  sensitive: 'Sensitive',
  /** Badge: a formula field (calculated). */
  formula: 'Formula',
  /** Badge: a roll-up summary field (calculated from related records). */
  rollup: 'Roll-up',
  calculatedHint: 'Calculated fields are never editable.',
  /** Why some choices are unavailable for a field. {objects} is the object's plural name, lower-cased mid-sentence (e.g. “opportunities”). */
  notes: {
    nameAndRequired: 'Part of the record name and required to create {objects}, so it must stay editable.',
    required: 'Required to create {objects}, so it must stay editable.',
    inName: 'Part of the record name, so it can’t be hidden.',
    requiredNotReadOnly: 'Required to create {objects}, so it can’t be read only.',
  },
};
