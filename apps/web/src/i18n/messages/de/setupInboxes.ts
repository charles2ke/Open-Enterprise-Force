import type { Translation } from '../../index.ts';

export default {
  title: 'Gemeinsame Posteingänge',
  subtitle:
    'Postfächer, in denen Ihr Team gemeinsam arbeitet, z. B. support@ oder sales@. Die E-Mails werden in Datensätzen protokolliert und zu Unterhaltungen gruppiert, die von Mitgliedern zugewiesen, beantwortet und abgeschlossen werden.',
  new: 'Neuer gemeinsamer Posteingang',
  list: 'Gemeinsame Posteingänge',
  empty: 'Noch keine gemeinsamen Posteingänge',
  emptyHelp: 'Verbinden Sie zuerst das Postfach unter „Meine Einstellungen“ und machen Sie es dann hier zu einem gemeinsamen Posteingang.',
  howItWorks:
    'Das Postfach wird im Namen seines Inhabers synchronisiert: E-Mails von bekannten Personen werden in deren Datensätzen protokolliert, und E-Mails von unbekannten Absendern erzeugen einen Lead oder Kundenvorgang, der dem Inhaber gehört. Mitglieder sehen die Unterhaltungen unter „Gemeinsamer Posteingang“ und antworten von der Adresse des Posteingangs.',
  howVisibility:
    'Mitglieder sehen alle Nachrichten des Posteingangs, aber nur die Datensätze, die sie laut ihrer Rolle lesen dürfen. Um zu antworten, benötigen sie Zugriff auf den Datensatz, in dem die Unterhaltung protokolliert ist.',

  form: 'Gemeinsamer Posteingang',
  newTitle: 'Neuer gemeinsamer Posteingang',
  editTitle: '{name} bearbeiten',
  create: 'Posteingang erstellen',
  mailbox: 'Postfach',
  mailboxHelp: 'Eines Ihrer eigenen verbundenen Postfächer, das E-Mails lesen und senden kann. Es geht auf den Inhaber des Posteingangs über.',
  mailboxIs: 'Postfach: {address}',
  noMailbox:
    'Keines Ihrer verbundenen Postfächer kann ein gemeinsamer Posteingang werden: Es muss E-Mails sowohl lesen als auch senden können. Verbinden Sie zuerst unter {link} das Postfach (angemeldet mit der gemeinsamen Adresse).',
  mySettings: 'Meine Einstellungen',
  namePlaceholder: 'Support',
  unmatched: 'E-Mails von unbekannten Absendern',
  unmatchedHelp: 'Absender, die zu keinem Kontakt, Lead oder Account passen.',
  unmatchedCase: 'Erstellt einen Kundenvorgang',
  unmatchedLead: 'Erstellt einen Lead',
  owner: 'Inhaber',
  ownerHelp:
    'Das Postfach wird im Namen dieser Person synchronisiert. Ihr gehören die Leads und Kundenvorgänge, die für unbekannte Absender erstellt werden, und ihr können Unterhaltungen zugewiesen werden.',
  members: 'Mitglieder',
  membersHelp:
    'Personen, die im Posteingang arbeiten: Sie sehen seine Unterhaltungen, werden über neue, ihnen zugewiesene E-Mails benachrichtigt und können von seiner Adresse antworten.',
  filterMembers: 'Personen filtern',
  noPeople: 'Keine passenden Personen.',
  assignment: 'Automatische Zuweisung',
  assignmentHelp: 'Schreibt ein Kunde und ist die Unterhaltung noch niemandem zugewiesen, werden die Regeln der Reihe nach geprüft; die erste passende entscheidet. E-Mails aus der Zeit vor dem Postfach werden nicht zugewiesen.',
  rule: 'Regel {number}',
  ruleSender: 'Absender (Adresse oder Domain)',
  ruleKeyword: 'Betreff oder Nachricht enthält',
  ruleAssignee: 'Zuweisen an',
  ruleUp: 'Regel {number} nach oben',
  ruleRemove: 'Regel {number} entfernen',
  ruleAdd: 'Regel hinzufügen',
  fallback: 'Neue Unterhaltungen',
  fallbackElse: 'Wenn keine Regel passt',
  unassigned: 'Nicht zuweisen',
  inTurn: 'Reihum die nächste Person',
  includeOwner: 'Auch der Besitzer ist an der Reihe',
  createNote: 'E-Mails der letzten 14 Tage werden mit diesen Regeln erneut gelesen. Es kann daher einen Moment dauern, bis Unterhaltungen erscheinen.',

  created: 'Gemeinsamer Posteingang „{name}“ erstellt',
  saved: '{name} gespeichert',
  deleted: 'Gemeinsamer Posteingang „{name}“ gelöscht',

  edit: '{name} bearbeiten',
  delete: '{name} löschen',
  deleteTitle: 'Gemeinsamen Posteingang „{name}“ löschen?',
  deleteMessage:
    'Das Postfach geht als persönliches Postfach an {owner} zurück und erstellt keine Leads oder Kundenvorgänge mehr. Bereits protokollierte E-Mails bleiben in ihren Datensätzen erhalten; die Unterhaltungen des Posteingangs werden gelöscht.',

  open: { one: '{count} offen', other: '{count} offen' },
  summary: 'Inhaber: {owner} · {unmatched} · {members}',
  summaryLeads: 'unbekannte Absender erzeugen Leads',
  summaryCases: 'unbekannte Absender erzeugen Kundenvorgänge',
  memberCount: { one: '{count} Person', other: '{count} Personen' },
  ownerInactive: '{owner} ist deaktiviert, daher wird das Postfach nicht synchronisiert. Wählen Sie einen anderen Inhaber.',
} satisfies Translation['setupInboxes'];
