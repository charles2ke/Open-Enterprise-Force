import { plural } from '../../plural.ts';

/** Setup › Sharing Rules: organization-wide defaults and rules that open up record access. */
export default {
  /** Page title; same as the Setup menu item. */
  title: 'Sharing Rules',
  subtitle:
    'Open more records to roles that only see their own. Share the records owned by users with certain roles, or the records that match conditions. Edit access only applies to roles that can edit the object, and sharing never allows deleting. Roles that already see all records, or have no access to the object, aren’t affected.',
  newRule: 'New sharing rule',
  empty: {
    title: 'No sharing rules yet',
    text: 'Roles that can only see their own records get access to more of them through sharing rules.',
    create: 'Create your first sharing rule',
  },
  /** Number of sharing rules of an object, shown next to the object name. */
  ruleCount: plural({ one: '{count} rule', other: '{count} rules' }),
  /** Access a rule gives to the records it shares (dropdown choices and badges). */
  access: {
    read: 'Read only',
    edit: 'Read and edit',
  },
  /** {roles}: comma-separated names of the roles that get access. */
  sharedWith: 'Shared with: {roles}',
  /** Accessible name of the on/off switch of a rule; {name} is the rule name. */
  activeLabel: '{name} active',
  /** Accessible name of a button; {name} is the rule name. */
  edit: 'Edit {name}',
  /** Accessible name of a button; {name} is the rule name. */
  delete: 'Delete {name}',
  /** {name} is the rule name. */
  deleteTitle: 'Delete {name}?',
  deleteMessage: 'Roles that get records through this rule lose that access right away.',
  deleteConfirm: 'Delete rule',
  /** Confirmations; {name} is the rule name. */
  toasts: {
    created: '{name} created',
    saved: '{name} saved',
    activated: '{name} activated',
    deactivated: '{name} deactivated',
    deleted: '{name} deleted',
  },

  /** One-line description of the records a rule shares. */
  summary: {
    /** {roles}: comma-separated role names, e.g. “Records owned by Sales Rep, Sales Manager”. The form follows the number of roles. */
    owner: plural({ other: 'Records owned by {roles}' }),
    /**
     * {conditions}: the rule's conditions as “<field> <operator> <value>”, joined with `and` or `or`,
     * e.g. “Records where Industry equals Energy and Amount greater than 1000”.
     */
    criteria: 'Records where {conditions}',
    /** Shown instead of the conditions while the rule's object is unavailable. */
    conditionCount: plural({ one: 'Records matching {count} condition', other: 'Records matching {count} conditions' }),
    /** Joins conditions that must all match; {left} and {right} are conditions such as “Industry equals Energy”. */
    and: '{left} and {right}',
    /** Joins conditions of which at least one must match. */
    or: '{left} or {right}',
    /** Value of a user condition: the person viewing the records, e.g. “Owner equals the current user”. */
    currentUser: 'the current user',
    /** Relative dates as condition values, mid-sentence, e.g. “Close Date equals this month”. */
    dates: {
      TODAY: 'today',
      YESTERDAY: 'yesterday',
      TOMORROW: 'tomorrow',
      THIS_WEEK: 'this week',
      LAST_WEEK: 'last week',
      NEXT_WEEK: 'next week',
      THIS_MONTH: 'this month',
      LAST_MONTH: 'last month',
      NEXT_MONTH: 'next month',
      THIS_QUARTER: 'this quarter',
      LAST_QUARTER: 'last quarter',
      NEXT_QUARTER: 'next quarter',
      THIS_YEAR: 'this year',
      LAST_YEAR: 'last year',
      NEXT_YEAR: 'next year',
    },
  },

  /** Notes under a role in “Share with”: why sharing with it changes nothing, or less than the rule asks. */
  hints: {
    noAccess: 'No access to this object',
    seesAll: 'Already sees all records',
    readOnly: 'Gets read access only — can’t edit this object',
  },

  /** Dialog to create or edit a sharing rule. */
  form: {
    newTitle: 'New sharing rule',
    editTitle: 'Edit sharing rule',
    /** Example rule name. */
    namePlaceholder: 'Share partner accounts with support',
    objectFixed: 'The object of an existing rule can’t be changed.',
    chooseObject: 'Choose an object…',
    /** Section heading: which records the rule shares. */
    whichRecords: '1. Which records',
    ruleType: 'Rule type',
    /** Kinds of sharing rules (radio buttons with a title and a description). */
    types: {
      owner: {
        title: 'Records owned by roles',
        text: 'Share the records owned by users with certain roles.',
      },
      criteria: {
        title: 'Records matching conditions',
        text: 'Share the records that match conditions, whoever owns them.',
      },
    },
    ownerRoles: 'Owner roles',
    ownerRolesHelp: 'Records owned by users with these roles are shared.',
    conditions: 'Conditions',
    /** {currentUser}: the condition value “Current user”. */
    conditionsHelp: 'Records that match are shared. “{currentUser}” means the person viewing the records.',
    chooseObjectFirst: 'Choose an object to add conditions.',
    /** Section heading: the roles that get access. */
    whoGetsAccess: '2. Who gets access',
    shareWith: 'Share with',
    shareWithHelp: 'Users with these roles get access to the records.',
    /** Label of the dropdown choosing “Read only” or “Read and edit”. */
    access: 'Access',
    accessHelp: 'Edit access only applies to roles that can edit this object. Sharing never allows deleting records.',
    changeObjectTitle: 'Change the object?',
    changeObjectMessage: 'The conditions refer to the current object and will be cleared.',
    changeObjectConfirm: 'Change object',
    /** Why the rule can't be saved yet (shown next to the Save button). */
    problems: {
      enterName: 'Enter a name.',
      chooseObject: 'Choose an object.',
      chooseOwnerRoles: 'Choose the roles whose records are shared.',
      addCondition: 'Add at least one condition.',
      chooseShareWith: 'Choose the roles to share records with.',
    },
  },
};
