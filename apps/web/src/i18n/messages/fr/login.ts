import type { Translation } from '../../index.ts';

export default {
  tagline: 'Le CRM agentique pour toute votre entreprise.',
  intro: 'Une plateforme unique pilotée par les métadonnées pour les clients, le travail et les collaborateurs, avec des agents IA intégrés.',
  highlights: {
    sales: 'Ventes : pistes, comptes, pipeline, devis et prévisions',
    service: 'Service : requêtes, base de connaissances et SLA',
    work: 'Travail : projets, tableaux, calendriers et chronologies',
    people: 'RH : employés, congés, évaluations et recrutement',
    ai: 'Des agents IA qui agissent avec les mêmes autorisations que vous',
  },
  license: 'Open source · AGPL-3.0',

  title: 'Connexion',
  subtitle: 'Bon retour parmi nous. Saisissez votre e-mail professionnel et votre mot de passe.',
  submit: 'Se connecter',

  demo: {
    signInAs: 'Entreprise de démonstration : se connecter en tant que',
    password: 'Mot de passe de démonstration : {password}',
  },

  mfa: {
    code: {
      title: 'Authentification à deux facteurs',
      intro: 'Saisissez le code à 6 chiffres de votre application d’authentification ou l’un de vos codes de récupération.',
    },
    enroll: {
      title: 'Configurer l’authentification à deux facteurs',
      intro: 'Votre rôle exige l’authentification à deux facteurs. Ajoutez titoForce à votre application d’authentification, puis saisissez le code qu’elle affiche.',
    },
    recovery: {
      title: 'Enregistrez vos codes de récupération',
      intro: 'L’authentification à deux facteurs est configurée. Utilisez l’un de ces codes pour vous connecter si vous perdez votre application d’authentification.',
    },
    verify: 'Vérifier',
    verifyAndSignIn: 'Vérifier et se connecter',
    back: 'Retour à la connexion',
  },

  sso: {
    or: 'ou',
    signInWith: 'Se connecter avec {name}',
    errors: {
      expired: 'Votre tentative d’authentification unique a expiré ou a été lancée dans un autre navigateur. Veuillez réessayer.',
      denied: 'Le fournisseur d’identité a refusé la connexion.',
      failed: 'L’authentification unique a échoué. Veuillez réessayer ou demander à votre administrateur de vérifier les paramètres du fournisseur.',
      disabled: 'Ce fournisseur d’authentification unique n’est pas disponible.',
      no_email: 'Le fournisseur d’identité n’a pas communiqué votre adresse e-mail.',
      unverified_email: 'Le fournisseur d’identité n’a pas vérifié votre adresse e-mail.',
      domain_not_allowed: 'Votre adresse e-mail n’appartient pas à un domaine autorisé à se connecter avec ce fournisseur.',
      not_provisioned: 'Aucun utilisateur titoForce n’a votre adresse e-mail. Demandez à votre administrateur de vous ajouter.',
      inactive: 'Votre compte titoForce est désactivé.',
      rate_limited: 'Trop de tentatives de connexion. Veuillez patienter une minute, puis réessayer.',
    },
  },
} satisfies Translation['login'];
