import type { Translation } from '../../index.ts';

export default {
  network: 'Impossible de joindre le serveur titoForce. Vérifiez votre connexion et réessayez.',
  api: {
    unauthenticated: 'Veuillez vous connecter',
    invalid_credentials: 'E-mail ou mot de passe incorrect',
    rate_limited: 'Trop de demandes. Veuillez patienter un instant et réessayer.',
    invalid_password: 'Votre mot de passe actuel est incorrect',
    challenge_expired: 'Votre tentative de connexion n’est plus valide. Veuillez vous reconnecter.',
    invalid_code: 'Ce code n’est pas valide. Vérifiez votre application d’authentification et réessayez.',
    unsupported_media_type: 'Envoyez les requêtes avec « Content-Type: application/json »',
    invalid_json: 'Le corps de la requête n’est pas un JSON valide',
    forbidden: 'Vous n’avez pas l’autorisation d’effectuer cette action.',
    not_found: 'L’élément est introuvable ou vous n’y avez pas accès.',
    edit_conflict: 'Quelqu’un d’autre a modifié cet enregistrement pendant que vous le modifiiez.',
    organization_not_found: 'Aucune organisation ne correspond à cet identifiant.',
    organization_mismatch: 'Cette adresse appartient à une autre organisation.',
    organization_suspended: 'Cette organisation est suspendue. Contactez l’administrateur du serveur.',
    organization_unavailable: 'Cette organisation est en cours de préparation. Réessayez dans un instant.',
    nothing_to_deploy: 'Sélectionnez au moins un composant nouveau ou modifié à déployer.',
    mail_server_error: 'Le serveur de messagerie de l’organisation n’a pas accepté le message.',
    email_not_logged: 'L’e-mail a été envoyé, mais il n’a pas pu être consigné.',
    credentials_unreadable: 'Les informations de connexion enregistrées pour ce compte ne sont plus lisibles. Reconnectez le compte.',
    secret_key_missing: 'Le serveur a besoin d’une clé secrète (TITO_SECRET_KEY) pour cela. Contactez l’administrateur du serveur.',
    not_configured: 'Ce fournisseur n’est pas configuré sur ce serveur.',
    http_error: 'Échec de la demande',
  },
} satisfies Translation['errors'];
