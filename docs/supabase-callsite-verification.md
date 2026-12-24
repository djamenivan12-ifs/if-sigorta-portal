# Cartographie vérifiée des appels Supabase — première passe

Date : 2026-12-24  
Référence du code : `develop` / `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
Branche documentaire : `migration/cloudflare-d1-audit`

> Cette note s'appuie sur la lecture directe de fichiers source précis. Elle n'est pas encore un scan exhaustif de tout le dépôt. Aucun appel n'a été exécuté contre la production par cette revue et aucune donnée n'a été modifiée.

## 1. Clients Supabase et implication pour la migration

| Fichier vérifié | Fait confirmé dans le code | Conséquence |
|---|---|---|
| `lib/supabase/client.ts` | Construit un client navigateur via `createBrowserClient`, URL et clé publishable | Supprimer ce point d'accès seulement quand ses consommateurs ont été migrés |
| `lib/supabase/server.ts` | Crée le client SSR avec les cookies Next.js; la session est propagée par `getAll/setAll` | Le remplacement doit conserver le comportement de session et le renouvellement des cookies |
| `lib/supabase/service.ts` | Crée un client serveur avec `SUPABASE_SERVICE_ROLE_KEY`, session persistante désactivée | Le rôle privilégié doit devenir un accès serveur non exposé au navigateur, jamais une clé cliente |
| `lib/auth/getVerifiedUser.ts` | Utilise `supabase.auth.getUser()` et `React cache` par rendu | Vérifier la révocation de session et la source des rôles, pas seulement décoder un cookie |
| `lib/auth/requireApiRole.ts` | Vérifie l'utilisateur puis lit le rôle dans `user.app_metadata`; retourne 401/403 | Reproduire la séparation authentification/autorisation et les codes d'erreur |
| `lib/auth/requireApiPartner.ts` | Vérifie Auth, rôle `partner`, puis recherche le partenaire via service role sur `partners.auth_user_id`; vérifie `is_active` | L'identité partenaire doit être liée à une ligne D1 active, contrôlée côté serveur |
| `lib/auth/requirePartner.ts` | Même association partenaire pour les pages protégées, avec redirections dédiées | Tests distincts pour API et navigation |
| `lib/auth/requireRole.ts` | Utilise l'utilisateur vérifié et `app_metadata`; redirige vers connexion/refus d'accès | Les rôles ne doivent pas être contrôlés seulement côté interface |

## 2. Appels directs confirmés dans les routes

### `app/api/requests/route.ts`
Lecture du code confirmée :
- importe `createServiceClient`, `consumeRateLimit`, `verifyStoredDocument`, `prepareDocumentCopy`, `logActivity` et le calcul de prix serveur;
- nom de bucket `insurance-documents`;
- types initiaux `passport`, `kimlik_front`, `kimlik_back`;
- taille maximale déclarée : 10 MiB;
- limitation IP : 8 demandes / 10 minutes;
- vérifie le préfixe de chemin `pending/{uploadSessionId}/{documentType}/`;
- le commentaire du code précise que les fichiers ont déjà été envoyés directement au stockage et que la route traite ensuite le JSON.

**Migration :** remplacer les opérations Storage et appels DB tout en conservant validation de fichier, rate limit, session d'upload, copie préparée, déduplication et comportement idempotent. Le reste de la fonction POST doit être parcouru avant d'écrire un contrat complet.

### `app/api/tracking/route.ts`
Lecture du code confirmée :
- utilise `createServiceClient`;
- limitation IP : 30 essais / 10 minutes;
- limitation par identité de suivi : 10 essais / 10 minutes;
- recherche `insurance_requests` par `request_code`;
- filtre explicitement `source = direct`, pour empêcher l'accès public aux dossiers partenaires;
- vérifie ensuite le numéro WhatsApp du client (la fonction continue au-delà de l'extrait relu).

**Migration :** test de sécurité négatif obligatoire : un dossier partenaire ne doit pas être récupérable depuis le suivi public, même si son code est connu.

### `app/api/partner/requests/route.ts`
Lecture du début du fichier confirmée :
- utilise `requireApiPartner`, `createServiceClient`, `verifyStoredDocument` et `prepareDocumentCopy`;
- même bucket `insurance-documents`;
- taille maximale déclarée : 10 MiB;
- les tarifs sont calculés par `calculatePartnerInsurancePriceServer`;
- le payload conserve la langue `fr | en | tr`.

**Migration :** préserver l'isolation des dossiers par partenaire, le calcul tarifaire serveur et le parcours de documents. La fonction complète reste à examiner avant d'affirmer la liste exhaustive des tables/RPC utilisées.

## 3. Matrice de portage immédiat

| Capacité | Comportement à conserver | Validation exigée avant remplacement |
|---|---|---|
| Auth SSR | Cookies, session renouvelée, utilisateur vérifié | connexion, déconnexion, session expirée/révoquée |
| Rôles | rôle serveur, réponse 401/403 | admin, agent, partenaire, rôle manquant/invalide |
| Partenaire | correspondance `auth_user_id`, compte actif | compte absent, désactivé, mauvais partenaire |
| Upload | chemin temporaire borné à une session et un type | chemin forgé, session d'une autre demande, fichier trop gros |
| Suivi public | code + WhatsApp, uniquement source direct | partenaire interdit, mauvais numéro, rate limit |
| Prix | calcul serveur, prix partenaire distinct | client ne peut pas imposer son prix calculé |
| Stockage privé | bucket privé, vérification taille/signature | accès sans session, URL expirée, type de fichier invalide |

## 4. Prochaine collecte nécessaire

La suite du scan doit couvrir systématiquement :
1. tous les appels `.from(`, `.rpc(`, `.storage.from(`, `.auth` et les usages de `createServiceClient`;
2. chaque route API avec tables/RPC/storage exacts et rôles exigés;
3. les pages serveur et composants navigateur qui appellent Supabase directement;
4. les dépendances sur `auth.users`, `app_metadata`, policies RLS et fonctions SECURITY DEFINER;
5. les opérations qui doivent rester atomiques en D1 et celles qui doivent être mises en file.

Ne pas inférer une liste complète des tables à partir des seuls extraits de cette première passe.

## 5. Garde-fous

- Aucun déploiement, merge ou changement de configuration.
- Aucun changement de schéma ou d'accès en production.
- Aucun téléchargement, déplacement ou effacement de documents clients.
- Les clés de service restent strictement côté serveur.
- Les données personnelles ne doivent pas être copiées vers R2 avant revue de résidence, transfert transfrontalier et accès.
