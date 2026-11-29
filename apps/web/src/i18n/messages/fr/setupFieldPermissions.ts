import type { Translation } from '../../index.ts';

export default {
  title: 'Autorisations sur les champs',
  help: 'Les champs sont modifiables, sauf si vous les limitez ici ; les champs sensibles sont masqués, sauf si le rôle peut les afficher. Seuls les objets que le rôle peut lire sont répertoriés.',
  setupAccess: 'Les rôles ayant accès à la configuration peuvent voir et modifier tous les champs.',
  filterLabel: 'Filtrer les objets et les champs',
  filterPlaceholder: 'Filtrer les objets et les champs…',
  noMatches: 'Aucun objet ni champ ne correspond à votre filtre',
  empty: {
    title: 'Aucun objet à afficher',
    text: 'Donnez d’abord au rôle l’accès en lecture à un objet.',
  },
  access: {
    edit: 'Modifiable',
    read: 'Lecture seule',
    none: 'Masqué',
  },
  fieldAccess: 'Accès au champ {field}',
  summary: {
    hidden: { one: '{count} masqué', other: '{count} masqués' },
    readOnly: { other: '{count} en lecture seule' },
    allEditable: 'Tous les champs modifiables',
  },
  reset: 'Réinitialiser les autorisations sur les champs de {object}',
  noFields: 'Cet objet n’a aucun champ.',
  showing: { other: 'Champs affichés : {shown} sur {count}.' },
  sensitive: 'Sensible',
  formula: 'Formule',
  rollup: 'Cumul',
  calculatedHint: 'Les champs calculés ne sont jamais modifiables.',
  notes: {
    nameAndRequired: 'Fait partie du nom de l’enregistrement et est obligatoire pour créer des {objects} : il doit donc rester modifiable.',
    required: 'Obligatoire pour créer des {objects} : il doit donc rester modifiable.',
    inName: 'Fait partie du nom de l’enregistrement : il ne peut donc pas être masqué.',
    requiredNotReadOnly: 'Obligatoire pour créer des {objects} : il ne peut donc pas être en lecture seule.',
  },
} satisfies Translation['setupFieldPermissions'];
