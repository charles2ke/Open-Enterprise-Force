import type { Translation } from '../../index.ts';

export default {
  title: 'Authentification unique',
  subtitle:
    'Permettez aux personnes de se connecter via le fournisseur d’identité de votre organisation, avec OpenID Connect ou SAML 2.0. Sur la page de connexion, elles cliquent sur « Se connecter avec » suivi du nom du fournisseur. L’adresse e-mail vérifiée par le fournisseur d’identité doit correspondre à un utilisateur actif, sauf si le fournisseur crée les utilisateurs lors de leur première connexion. Le fournisseur d’identité gère l’authentification multifacteur pour ces connexions. La déconnexion unique n’est pas prise en charge.',
  newProvider: 'Nouveau fournisseur',
  baseUrlHint: 'Les adresses des fournisseurs commencent par {baseUrl}. Si les personnes ou le fournisseur d’identité accèdent à titoForce par une autre adresse, définissez TITO_PUBLIC_URL sur le serveur.',
  edit: 'Modifier {name}',
  delete: 'Supprimer {name}',

  empty: {
    title: 'Aucun fournisseur d’authentification unique pour le moment',
    text: 'Connectez un fournisseur d’identité tel qu’Okta, Microsoft Entra ID ou Google Workspace.',
    action: 'Ajouter votre premier fournisseur',
  },

  types: {
    oidc: {
      label: 'OpenID Connect',
      help: 'Pour la plupart des fournisseurs d’identité, par exemple Okta, Microsoft Entra ID, Google Workspace ou Auth0.',
    },
    saml: {
      label: 'SAML 2.0',
      help: 'Pour les fournisseurs d’identité qui ne proposent que SAML, par exemple AD FS.',
    },
  },

  urls: {
    redirect: 'URI de redirection',
    acs: 'URL ACS',
    entityId: 'ID d’entité',
    metadata: 'URL des métadonnées',
  },

  copy: {
    label: 'Copier {label}',
    copied: 'Copié dans le presse-papiers : {label}',
    failed: 'Impossible de copier. Sélectionnez le texte et copiez-le manuellement.',
  },

  fields: {
    id: 'Identifiant',
    issuer: 'URL de l’émetteur',
    clientId: 'ID client',
    clientSecret: 'Secret client',
    scopes: 'Étendues',
    tokenAuth: 'Authentification au point de terminaison de jeton',
    entryPoint: 'URL d’authentification unique',
    idpIssuer: 'Émetteur du fournisseur d’identité',
    cert: 'Certificat de signature',
    spEntityId: 'ID d’entité du fournisseur de services',
    emailAttribute: 'Attribut d’e-mail',
    nameAttribute: 'Attribut de nom',
    defaultRole: 'Rôle par défaut',
    allowedDomains: 'Domaines d’e-mail autorisés',
  },

  tokenAuthMethods: {
    basic: 'Authentification Basic (client_secret_basic)',
    post: 'Corps de la requête POST (client_secret_post)',
  },

  form: {
    newTitle: 'Nouveau fournisseur d’authentification unique',
    typeLocked: 'Le type d’un fournisseur ne peut pas être modifié.',
    nameHelp: 'Affiché sur la page de connexion sous la forme « Se connecter avec {name} ».',
    idHelp: 'Fait partie des adresses ci-dessous. Il ne pourra pas être modifié par la suite.',
    idLocked: 'L’identifiant d’un fournisseur ne peut pas être modifié.',
    idInvalid: 'Utilisez de 2 à 40 lettres minuscules, chiffres et tirets, en commençant par une lettre.',
    idTaken: 'Un fournisseur avec cet identifiant existe déjà.',
    enabledHelp: 'Les fournisseurs désactivés n’apparaissent pas sur la page de connexion et ne permettent pas de se connecter.',
    addresses: {
      title: 'Adresses à enregistrer',
      oidc: 'Ajoutez cet URI de redirection à l’application que vous enregistrez auprès du fournisseur d’identité.',
      saml: 'Communiquez-les au fournisseur d’identité, ou laissez-le les lire depuis l’URL des métadonnées.',
    },
    oidc: {
      title: 'Paramètres OpenID Connect',
      issuerHelp: 'L’adresse https:// du fournisseur d’identité, sans /.well-known/openid-configuration.',
      secretHelp: 'Définissez TITO_SECRET_KEY sur le serveur pour chiffrer les secrets client dans la base de données.',
      secretHelpPublic: 'Laissez vide pour un client public. Définissez TITO_SECRET_KEY sur le serveur pour chiffrer les secrets client dans la base de données.',
      secretStored: 'Enregistré (laissez vide pour le conserver)',
      removeSecret: 'Supprimer le secret enregistré',
      scopesHelp: 'Séparées par des espaces. L’étendue openid est toujours incluse.',
      tokenAuthHelp: 'La façon dont titoForce envoie le secret client au fournisseur d’identité.',
    },
    saml: {
      title: 'Paramètres SAML 2.0',
      entryPointHelp: 'L’adresse https:// qui reçoit les demandes de connexion (liaison HTTP-Redirect).',
      idpIssuerHelp: 'L’ID d’entité du fournisseur d’identité. Laissez vide pour ne pas vérifier l’émetteur.',
      certHelp: 'Le certificat de signature du fournisseur d’identité, au format PEM.',
      spEntityIdHelp: 'Laissez vide pour utiliser l’URL des métadonnées.',
      emailAttributeHelp: 'Laissez vide si le NameID est l’adresse e-mail.',
      nameAttributeHelp: 'Laissez vide pour utiliser un attribut courant, comme displayName.',
    },
    access: {
      title: 'Qui peut se connecter',
      jit: 'Créer les utilisateurs à la première connexion',
      jitOn: 'Les personnes dont l’adresse e-mail ne correspond encore à aucun utilisateur obtiennent un nouvel utilisateur avec le rôle par défaut.',
      jitOff: 'Seuls les utilisateurs existants et actifs peuvent se connecter. Leur adresse e-mail doit correspondre à celle du fournisseur d’identité.',
      defaultRoleHelp: 'Le rôle attribué aux nouveaux utilisateurs. Les rôles disposant de l’accès à la configuration ne peuvent pas être utilisés.',
      chooseRole: 'Choisissez un rôle…',
      allowedDomainsHelp: 'Un par ligne ou séparés par des virgules. Laissez vide pour autoriser tous les domaines.',
    },
    problems: {
      name: 'Saisissez un nom.',
      id: 'Saisissez un identifiant.',
      fixId: 'Corrigez l’identifiant.',
      issuer: 'Saisissez l’URL de l’émetteur.',
      clientId: 'Saisissez l’ID client.',
      entryPoint: 'Saisissez l’URL d’authentification unique.',
      cert: 'Collez le certificat de signature.',
      defaultRole: 'Choisissez le rôle par défaut.',
    },
  },

  card: {
    enabledLabel: '{name} activé',
    register: 'À enregistrer auprès du fournisseur d’identité',
    secretStored: 'Enregistré',
    secretNone: 'Aucun',
    issuerNotChecked: 'Non vérifié',
    newUsers: 'Nouveaux utilisateurs',
    createsUsers: 'Crée les utilisateurs avec le rôle {role}',
    existingOnly: 'Seuls les utilisateurs existants peuvent se connecter',
    anyDomain: 'Tous les domaines',
    noRole: 'aucun',
  },

  toasts: {
    added: 'Fournisseur {name} ajouté',
    saved: 'Fournisseur {name} enregistré',
    deleted: 'Fournisseur {name} supprimé',
    enabled: 'Fournisseur {name} activé',
    disabled: 'Fournisseur {name} désactivé',
  },

  deleteDialog: {
    title: 'Supprimer {name} ?',
    message: 'Les personnes ne pourront plus se connecter avec {name}. Leurs utilisateurs sont conservés, mais les personnes sans mot de passe ne pourront pas se connecter tant qu’elles n’en auront pas.',
    confirm: 'Supprimer le fournisseur',
  },
} satisfies Translation['setupSso'];
