# Audit des accès applicatifs avant migration D1/R2

Date de l'audit : 2026-12-24
Branche examinée : `develop`
Portée : lecture de fichiers du dépôt; aucun test d'exécution, aucune modification de production.

## 1. Authentification actuelle

Les modules `lib/supabase/server.ts` et `lib/supabase/client.ts` utilisent `@supabase/ssr` :
- le serveur lit/écrit les cookies via `next/headers`;
- le navigateur crée un client Supabase avec l'URL publique et la clé publishable;
- les cookies sont configurés dans les deux environnements.

La fonction `lib/supabase/service.ts` crée un client `@supabase/supabase-js` avec `SUPABASE_SERVICE_ROLE_KEY`. Elle est marquée `server-only` et vérifie la présence des variables. Cette clé contourne les politiques RLS : elle doit rester strictement côté serveur, ne jamais être envoyée au navigateur ni apparaître dans les logs ou le dépôt.

Un remplacement de Supabase Auth ne peut pas se limiter à changer les variables d'environnement : il faut reproduire la session/cookies, le renouvellement, la déconnexion, les rôles, les associations partenaires et les contrôles côté serveur. Aucun mécanisme alternatif d'authentification n'est encore validé.

## 2. Routes publiques examinées

### `GET /api/contact-settings`

La route utilise le client service-role pour lire uniquement le numéro WhatsApp actif dans `contact_settings`, puis renvoie le numéro normalisé. Elle retourne `Cache-Control: no-store`.

À préserver pendant la migration :
- ne renvoyer que les champs publics nécessaires;
- ne pas exposer les paramètres bancaires ou d'autres lignes de configuration;
- tester le cas sans numéro actif et les valeurs mal formées.

### `POST /api/tracking`

La route utilise le client service-role. Les contrôles visibles avant toute réponse dossier :
- limite IP : 30 requêtes par fenêtre de 10 minutes;
- limite par combinaison code dossier + téléphone : 10 requêtes par fenêtre de 10 minutes;
- normalisation du code et du numéro;
- recherche limitée à `source = direct`, excluant les dossiers partenaires;
- comparaison du numéro WhatsApp fourni avec celui du client;
- même réponse 404 pour un dossier absent et pour un téléphone non concordant;
- `Cache-Control: no-store`;
- récupération des polices par année et indication de disponibilité.

Point à tester : en cas d'erreur de lecture du paiement, la route journalise l'erreur et poursuit avec un paiement potentiellement absent. Vérifier que cette dégradation est intentionnelle et que le client ne confond pas une erreur de base avec l'absence réelle d'un paiement. Ne pas modifier ce comportement sans test métier.

La fonction de limitation de débit `lib/security/rateLimit` et ses dépendances doivent être migrées en même temps que la route; un simple portage de l'endpoint sans portage de la limite permettrait le contournement des protections.

## 3. Modèle de remplacement à valider

### Couche de données D1
- Créer des modules serveur explicites pour les cas d'usage plutôt que de reproduire une API générique de service-role.
- Chaque fonction reçoit un contexte d'autorisation validé côté serveur.
- Appliquer les filtres d'accès dans les requêtes et transactions, pas uniquement dans l'interface.
- Préserver l'idempotence des paiements, remboursements, écritures comptables et tâches de notification.
- Utiliser des tests de contrat comparant la réponse Supabase actuelle à la réponse D1 sur un jeu de données anonymisé.

### Stockage R2
- Le navigateur ne reçoit jamais de clé R2 ni d'accès public direct aux objets privés.
- Utiliser des clés opaques et des routes serveur authentifiées, avec contrôle de rôle et de relation au dossier avant téléchargement.
- Valider type, taille et signature réelle du contenu avant d'enregistrer un objet.
- Maintenir une trace d'audit sans écrire les secrets, chemins sensibles, numéros de passeport ou données personnelles dans les logs.
- Les archives annulées, les polices et les justificatifs ne sont jamais candidats à un nettoyage générique.

### Authentification et autorisations
Avant tout changement, produire une matrice route/rôle (administrateur principal, administrateur/agent, partenaire, client public) et tester les accès autorisés et interdits. Les rôles et associations partenaires doivent être lus depuis une source serveur fiable; une valeur fournie uniquement par le navigateur ne suffit pas.

## 4. Tests bloquants avant toute bascule

1. Connexion, rafraîchissement de session, expiration et déconnexion.
2. Refus d'accès croisé entre partenaires et aux routes admin pour un compte client.
3. Suivi public : dossier direct valide, dossier partenaire, code inconnu, mauvais téléphone, limite IP, limite identité.
4. Contact public : numéro actif, absent et mal formé; aucun champ non public dans la réponse.
5. Paiement accepté/refusé, remboursement, historique comptable et double soumission.
6. Lecture/téléchargement des polices année 1 et année 2; contrôle d'accès par dossier.
7. Téléversement invalide, fichier trop volumineux, type MIME mensonger et signature incorrecte.
8. Récupération après erreur réseau, reprises de tâches, idempotence et réconciliation de données.

## 5. Conclusion

Les routes examinées utilisent le client service-role et doivent donc porter elles-mêmes des contrôles d'accès stricts. Les contrôles du suivi public sont explicitement présents dans le code lu, mais ils n'ont pas été exécutés en test dans le cadre de cet audit. La migration D1/R2 reste une préparation documentaire : aucune route n'a été modifiée et aucun déploiement n'a eu lieu.
