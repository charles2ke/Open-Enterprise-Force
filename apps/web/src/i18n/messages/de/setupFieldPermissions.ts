import type { Translation } from '../../index.ts';

export default {
  title: 'Feldberechtigungen',
  help: 'Felder sind bearbeitbar, sofern Sie sie hier nicht einschränken; vertrauliche Felder sind ausgeblendet, sofern die Rolle sie nicht anzeigen darf. Es werden nur Objekte aufgeführt, die die Rolle lesen kann.',
  setupAccess: 'Rollen mit Setup-Zugriff können alle Felder sehen und bearbeiten.',
  filterLabel: 'Objekte und Felder filtern',
  filterPlaceholder: 'Objekte und Felder filtern…',
  noMatches: 'Keine Objekte oder Felder entsprechen Ihrem Filter',
  empty: {
    title: 'Keine Objekte zum Anzeigen',
    text: 'Geben Sie der Rolle zuerst Lesezugriff auf ein Objekt.',
  },
  access: {
    edit: 'Bearbeitbar',
    read: 'Schreibgeschützt',
    none: 'Ausgeblendet',
  },
  fieldAccess: 'Zugriff auf {field}',
  summary: {
    hidden: { other: '{count} ausgeblendet' },
    readOnly: { other: '{count} schreibgeschützt' },
    allEditable: 'Alle Felder bearbeitbar',
  },
  reset: 'Feldberechtigungen für {object} zurücksetzen',
  noFields: 'Dieses Objekt hat keine Felder.',
  showing: { other: 'Angezeigt: {shown} von {count} Feldern.' },
  sensitive: 'Vertraulich',
  formula: 'Formel',
  rollup: 'Rollup',
  calculatedHint: 'Berechnete Felder sind nie bearbeitbar.',
  notes: {
    nameAndRequired: 'Teil des Datensatznamens und zum Erstellen von {objects} erforderlich, daher muss es bearbeitbar bleiben.',
    required: 'Zum Erstellen von {objects} erforderlich, daher muss es bearbeitbar bleiben.',
    inName: 'Teil des Datensatznamens, daher kann es nicht ausgeblendet werden.',
    requiredNotReadOnly: 'Zum Erstellen von {objects} erforderlich, daher kann es nicht schreibgeschützt sein.',
  },
} satisfies Translation['setupFieldPermissions'];
