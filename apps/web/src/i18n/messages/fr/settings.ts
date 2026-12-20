import type { Translation } from '../../index.ts';

export default {
  title: 'Mes paramètres',

  profile: {
    title: 'Profil',
    jobTitle: 'Fonction',
    adminHint: 'Modifiez les noms, fonctions et rôles dans {link}.',
    usersLink: 'Configuration › Utilisateurs',
    askAdmin: 'Demandez à un administrateur de modifier votre nom, votre fonction ou votre rôle.',
  },

  password: {
    title: 'Modifier le mot de passe',
    current: 'Mot de passe actuel',
    new: 'Nouveau mot de passe',
    help: 'Au moins 8 caractères.',
    confirm: 'Confirmer le nouveau mot de passe',
    mismatch: 'Les mots de passe ne correspondent pas',
    submit: 'Mettre à jour le mot de passe',
    changed: 'Mot de passe modifié. Vos autres sessions ont été déconnectées.',
    ssoOnly: 'Vous vous connectez avec l’authentification unique : vous n’avez donc pas de mot de passe titoForce à modifier.',
  },

  mfa: {
    title: 'Authentification à deux facteurs',
    on: 'Activée',
    off: 'Désactivée',
    ssoOnly: 'Vous vous connectez avec l’authentification unique : c’est donc votre fournisseur d’identité qui gère l’authentification à deux facteurs.',
    turnedOnAt: 'Activée le {date}',
    codesLeft: { one: '{count} code de récupération restant', other: '{count} codes de récupération restants' },
    lowCodes: {
      one: '{count} code de récupération restant. Générez-en de nouveaux pour pouvoir vous connecter si vous perdez votre application d’authentification.',
      other: '{count} codes de récupération restants. Générez-en de nouveaux pour pouvoir vous connecter si vous perdez votre application d’authentification.',
    },
    newCodes: 'Nouveaux codes de récupération',
    turnOff: 'Désactiver',
    required: 'Votre rôle exige l’authentification à deux facteurs.',
    intro: 'Protégez votre compte avec un code d’une application d’authentification lorsque vous vous connectez avec votre mot de passe.',
    requiredSetup: 'Votre rôle exige l’authentification à deux facteurs. Configurez-la maintenant, sinon elle vous sera demandée à votre prochaine connexion.',
    setUp: 'Configurer l’authentification à deux facteurs',
    anyCodeHelp: 'Le code à 6 chiffres de votre application d’authentification ou un code de récupération.',
    appCodeHelp: 'Le code à 6 chiffres que votre application affiche pour titoForce.',
    turnOn: 'Activer',
    turnedOn: 'L’authentification à deux facteurs est activée',
    turnedOnDetail: 'L’authentification à deux facteurs est activée. Vos sessions sur vos autres appareils ont été fermées. Si vous perdez votre application d’authentification, connectez-vous avec l’un de ces codes de récupération.',
    newCodesIntro: 'Vos codes de récupération actuels cesseront de fonctionner.',
    generateCodes: 'Générer des codes',
    newCodesDone: 'Voici vos nouveaux codes de récupération. Les anciens ne fonctionnent plus.',
    turnOffTitle: 'Désactiver l’authentification à deux facteurs',
    turnOffIntro: 'Vous vous connecterez uniquement avec votre mot de passe, et vos codes de récupération cesseront de fonctionner.',
    turnedOff: 'L’authentification à deux facteurs est désactivée',
  },

  appearance: {
    title: 'Apparence',
    solid: 'Utiliser des arrière-plans opaques au lieu du verre translucide dans ce navigateur',
  },

  language: {
    title: 'Langue',
    help: 'La langue de titoForce sur tous les appareils où vous vous connectez. Les libellés que vos administrateurs n’ont pas traduits restent en anglais.',
    browserDefault: 'Langue du navigateur ({language})',
  },

  defaultApp: {
    title: 'Application par défaut',
    help: 'L’application affichée après la connexion. Changer d’application depuis le lanceur d’applications met aussi à jour ce paramètre (enregistré dans ce navigateur).',
    changed: '{app} est désormais votre application par défaut',
  },

  ai: {
    title: 'Fournisseur d’IA',
    connected: 'Connecté',
    offline: 'Mode hors ligne',
    openai: 'Compatible OpenAI',
    rulesEngine: 'Moteur de règles intégré',
    endpoint: 'Les appels au modèle sont envoyés à {host}.',
    configuredBy: 'Le fournisseur est configuré par un administrateur au moyen de variables d’environnement du serveur.',
  },

  access: {
    title: 'Vos accès',
    capabilities: {
      setup: 'Administrer la configuration',
      manageAutomations: 'Gérer les automatisations, rapports et tableaux de bord',
      manageAgents: 'Gérer les agents IA',
      viewSensitive: 'Afficher les champs sensibles',
      requireMfa: 'Authentification à deux facteurs obligatoire',
    },
    read: 'Lecture',
    create: 'Création',
    edit: 'Modification',
    delete: 'Suppression',
    all: 'Tous',
    own: 'Les miens',
    footnote: '« {own} » désigne les enregistrements dont vous êtes propriétaire. Les objets que vous ne pouvez pas lire sont masqués.',
  },
} satisfies Translation['settings'];
