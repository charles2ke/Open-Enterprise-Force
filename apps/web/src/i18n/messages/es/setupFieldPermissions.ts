import type { Translation } from '../../index.ts';

export default {
  title: 'Permisos de campos',
  help: 'Los campos se pueden editar salvo que los limite aquí; los campos confidenciales están ocultos salvo que el rol pueda verlos. Solo se muestran los objetos que el rol puede leer.',
  setupAccess: 'Los roles con acceso a Configuración pueden ver y editar todos los campos.',
  filterLabel: 'Filtrar objetos y campos',
  filterPlaceholder: 'Filtrar objetos y campos…',
  noMatches: 'Ningún objeto ni campo coincide con el filtro',
  empty: {
    title: 'No hay objetos que mostrar',
    text: 'Primero, dé al rol acceso de lectura a un objeto.',
  },
  access: {
    edit: 'Editable',
    read: 'Solo lectura',
    none: 'Oculto',
  },
  fieldAccess: 'Acceso a {field}',
  summary: {
    hidden: { one: '{count} oculto', other: '{count} ocultos' },
    readOnly: { other: '{count} de solo lectura' },
    allEditable: 'Todos los campos editables',
  },
  reset: 'Restablecer los permisos de campos de {object}',
  noFields: 'Este objeto no tiene campos.',
  showing: { other: 'Mostrando {shown} de {count} campos.' },
  sensitive: 'Confidencial',
  formula: 'Fórmula',
  rollup: 'Resumen acumulado',
  calculatedHint: 'Los campos calculados nunca se pueden editar.',
  notes: {
    nameAndRequired: 'Forma parte del nombre del registro y es obligatorio para crear {objects}, así que debe seguir siendo editable.',
    required: 'Es obligatorio para crear {objects}, así que debe seguir siendo editable.',
    inName: 'Forma parte del nombre del registro, así que no se puede ocultar.',
    requiredNotReadOnly: 'Es obligatorio para crear {objects}, así que no puede ser de solo lectura.',
  },
} satisfies Translation['setupFieldPermissions'];
