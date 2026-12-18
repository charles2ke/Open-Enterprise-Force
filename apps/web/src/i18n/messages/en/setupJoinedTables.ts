import { plural } from '../../plural.ts';

/** Setup › Joined tables: saved tables that join several objects through their lookup fields into one denormalized table. */
export default {
  title: 'Joined Tables',
  subtitle: 'Join objects through their lookup fields into one denormalized table. Everyone sees only the records and fields their role lets them read.',
  new: 'New joined table',
  /** Accessible name of the list of joined tables. */
  list: 'Joined tables',
  empty: 'No joined tables yet',
  emptyHelp: 'Start from an object, add the objects related to it, and pick the columns you want.',
  /** Column headings of the list. */
  columns: {
    name: 'Name',
    objects: 'Objects',
    columns: 'Columns',
  },
  columnCount: plural({ one: '{count} column', other: '{count} columns' }),
  /** Button that opens the table in the GraphQL explorer. */
  queryInGraphql: 'Query with GraphQL',
  deleteTitle: 'Delete {name}?',
  deleteMessage: 'Integrations that query table_{apiName} through the GraphQL API will stop working.',
  deleted: 'Deleted {name}',
  created: 'Created {name}',
  saved: 'Saved {name}',
  back: 'All joined tables',
  newTitle: 'New joined table',

  /** Editor */
  details: 'Details',
  namePlaceholder: 'e.g. Deals with accounts',
  apiNameHelp: 'Lowercase letters, digits and underscores. The GraphQL API serves the table as table_{apiName}.',
  objects: 'Objects',
  objectsHelp: 'The first object is the base of the table: it has one row per record, repeated for each related record joined to it.',
  /** Select for the first object of the table. */
  base: 'Start from',
  chooseObject: 'Choose an object…',
  /** Select that adds a related object to the table. */
  addRelated: 'Add a related object',
  chooseRelated: 'Choose a related object…',
  /** Option of the related-object select: a lookup on the joined object. {field} is the lookup field, {object} the object it points at. */
  parentLink: '{field} ({object})',
  /** Option of the related-object select: records of another object that point at this one. {objects} is the plural label, {field} the lookup field. */
  childLink: '{objects} by {field}',
  /** Describes how a source is joined. {object} is the earlier object, {field} the lookup field. */
  joinedParent: '{field} of {object}',
  joinedChild: '{object} by {field}',
  /** Checkbox: an inner join. */
  required: 'Only rows that have one',
  requiredHelp: 'Leave unchecked to keep rows without a match, with blank columns.',
  /** Button that shows the filter of a source. */
  filter: 'Filter',
  removeSource: 'Remove {object}',
  /** Checklist of columns of each object. */
  pickColumns: 'Columns',
  pickColumnsHelp: 'Pick the fields of each object to show, in order.',
  /** Accessible name of the column checklist of an object. {object} is its label. */
  columnsOf: 'Columns of {object}',
  noColumns: 'Pick at least one column.',
  sortBy: 'Sort by',
  /** Option of the sort select when no column is chosen. */
  noSort: 'Default order',
  ascending: 'Ascending',
  descending: 'Descending',
  preview: 'Preview',
  /** Shown above the preview. {count} is the number of rows. */
  rows: plural({ one: '{count} row', other: '{count} rows' }),
  previewEmpty: 'No rows match.',
  previewHelp: 'Choose an object and some columns to see the table.',
  /** Accessible name of the preview table. */
  previewTable: 'Preview of the joined table',
  /** Heading of the card with the GraphQL query that reads the table. */
  graphql: 'GraphQL',
  graphqlHelp: 'Read this table from other systems with the GraphQL API (POST /api/graphql), signed in as the user whose access applies.',
  save: 'Save table',
  create: 'Create table',
  notFound: 'This joined table does not exist',
};
