import type { Translation } from '../../index.ts';

export default {
  title: 'Intégrations',
  subtitle: 'E-mails, calendriers, appels téléphoniques et fichiers. Les fournisseurs se configurent avec des variables d’environnement du serveur.',
  intro: 'Chacun connecte ses propres boîtes mail et calendriers, ajoute son numéro de téléphone et obtient un lien de calendrier dans {link}.',
  settingsLink: 'Mes paramètres',
  setWith: 'Défini par',
  configured: 'Configuré',
  notConfigured: 'Non configuré',

  server: {
    title: 'Serveur',
    secretKeySet: 'Clé secrète définie',
    noSecretKey: 'Aucune clé secrète',
    publicAddress: 'Adresse publique',
    publicAddressHelp:
      'La connexion avec Google et Microsoft, les liens de calendrier et les webhooks Twilio utilisent cette adresse : ce doit donc être celle par laquelle les utilisateurs et les fournisseurs accèdent à titoForce.',
    noSecretKeyWarning:
      'Les mots de passe et jetons des comptes connectés sont chiffrés avec une clé stockée dans la base de données. Définissez une clé secrète pour qu’une simple copie de la base de données ne suffise pas à les exposer. En production, aucun compte ne peut être connecté tant qu’elle n’est pas définie.',
  },

  relay: {
    title: 'Relais e-mail',
    on: 'Les personnes sans boîte mail connectée envoient depuis {from}, et les réponses arrivent à leur propre adresse.',
    off: 'Sans relais, seules les personnes qui connectent une boîte mail peuvent envoyer des e-mails depuis titoForce. Tout le monde peut toujours consigner des e-mails.',
  },

  sync: {
    title: 'Synchronisation et fichiers',
    interval: {
      one: 'Les comptes connectés sont synchronisés toutes les minutes. Chaque fichier peut faire jusqu’à {size}.',
      other: 'Les comptes connectés sont synchronisés toutes les {count} minutes. Chaque fichier peut faire jusqu’à {size}.',
    },
    manual: 'La synchronisation automatique est désactivée ; chacun synchronise ses comptes manuellement. Chaque fichier peut faire jusqu’à {size}.',
  },

  google: {
    help: 'Gmail et Google Agenda. Dans Google Cloud, activez Gmail API et Google Calendar API, puis créez un client OAuth de type « Application Web » avec cet URI de redirection :',
    redirect: 'URI de redirection Google',
    verification:
      'titoForce demande à lire Gmail, ce que Google considère comme un champ d’application restreint : sauf si l’application OAuth est interne à votre Google Workspace, Google doit la valider avant que d’autres personnes puissent se connecter.',
  },

  microsoft: {
    help: 'E-mail et calendrier Outlook via Microsoft Graph. Inscrivez une application dans Microsoft Entra ID avec un secret client et cet URI de redirection Web :',
    redirect: 'URI de redirection Microsoft',
    permissions:
      'Autorisations déléguées : User.Read, Mail.Read, Mail.Send, Calendars.ReadWrite et offline_access. Sauf si TITO_MICROSOFT_TENANT contient l’ID de votre locataire, l’application doit accepter les comptes de n’importe quel annuaire organisationnel.',
  },

  twilio: {
    title: 'Appels téléphoniques Twilio',
    on: 'Les appels partent du {number}. Le clic pour appeler fait d’abord sonner le téléphone de la personne ; quand elle appuie sur 1, Twilio la met en relation avec le client. Les appels vers ce numéro sonnent chez le propriétaire de l’enregistrement de l’appelant ; les appels des inconnus, et ceux destinés à des propriétaires sans numéro de téléphone, sont redirigés vers le premier administrateur.',
    off: 'Clic pour appeler et consignation des appels entrants. Sans Twilio, chacun consigne ses appels manuellement.',
    webhook: 'Webhook « A call comes in » du numéro (HTTP POST)',
    webhookLabel: 'Webhook vocal Twilio',
    signature: 'titoForce définit lui-même les rappels de statut de chaque appel. Les requêtes sont vérifiées à l’aide de la signature de Twilio, qui couvre l’adresse publique.',
  },

  accounts: {
    title: 'Comptes connectés',
    empty: 'Personne n’a encore connecté de boîte mail ni de calendrier.',
    table: 'Comptes connectés par fournisseur',
    provider: 'Fournisseur',
    accounts: 'Comptes',
    failing: 'Avec erreurs de synchronisation',
  },
} satisfies Translation['setupIntegrations'];
