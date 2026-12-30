# IF AUTO sur Cloudflare

## Périmètre

Le tableau de bord `/admin/if-auto` lit les compteurs D1 de l’environnement courant. La session est contrôlée par le portail et de nouveau par le Worker. Seuls les administrateurs peuvent les consulter. La page affiche une indisponibilité explicite si la base ou la migration manque. Une erreur ne doit jamais être présentée comme une file vide.

L’interface de référence provient de `feature/if-auto-admin-preview`. La préparation du portail remplace son écran statique par `portal/server/if-auto-page.tsx`. La branche historique et les modifications locales de l’opérateur Skyline restent séparées. Le contrôle en lecture seule reprend le protocole `if-auto-preview-v1`. Il fonctionne sans Vercel, sans Supabase et sans accès à Skyline.

## Lecture du tableau de bord

Le total couvre les dossiers au statut `payment_confirmed`. Une demande quitte le tableau quand la préparation commence ou quand son statut change. Ce compteur ne représente ni le nombre d’assurances vendues ni le solde de l’assureur.

La migration additive `0031_if_auto_observation.sql` installe deux réglages fermés par défaut. Aucun bouton ni aucune opération HTTP ne les ouvre. Avec les deux réglages actifs en simulation, une nouvelle transition de `payment_review` à `payment_confirmed` peut produire une seule observation par dossier. La décision de paiement doit correspondre au dossier, au paiement, à son auteur et aux dates de dépôt et de validation. Le montant doit être positif et identique au montant calculé. Les anciens dossiers restent hors file. Un changement de réglage incrémente la révision et retire les anciennes observations du compteur.

Chaque dossier exclu est classé une fois. Les affectations humaines, les polices ou coûts déjà enregistrés, les paiements incomplets, les remboursements même annulés et les accès partenaires inactifs restent sous contrôle humain. Les conditions sont relues à chaque consultation. Le journal conserve les identifiants internes nécessaires au rapprochement et le montant au moment du contrôle. Il ne conserve ni copie du passeport ni document.

## Réservation en préproduction

La migration additive `0032_if_auto_reservations.sql` conserve les réglages fermés. Une réservation exige les deux réglages actifs et une autorisation dans `if_auto_preview_control` pour la révision exacte de `if-sigorta-preview`. La première activation sur une base de test vide est réservée à l’opérateur D1 après le déploiement des deux services de préproduction.

La réservation est créée dans la même transaction que la nouvelle confirmation de paiement. Les identifiants du dossier et de la décision sont uniques. Un dossier réservé reste protégé en cas d’arrêt. Toute affectation concurrente, modification du paiement, création de police ou demande de remboursement est bloquée. Aucune tâche ne relance les anciens paiements. Les compteurs utilisent `if_auto_dispatch`, qui sépare dossiers réservés, observations en attente et reprises manuelles.

Seul un administrateur de préproduction peut consulter les références des 50 réservations les plus anciennes. Pour en libérer une, choisir **Reprendre manuellement** puis **Confirmer la reprise manuelle**. La confirmation exige une session valide, l’origine du portail et l’identifiant de la réservation. Elle enregistre une seule reprise, même si la réponse a été perdue. Elle laisse l’affectation à l’équipe. Les autres références apparaissent au fur et à mesure des reprises. Un arrêt ne libère aucun dossier automatiquement.

Pour suspendre les nouvelles réservations sur la base de préproduction, exécuter la commande suivante avec l’accès D1 de l’opérateur.

```sql
UPDATE if_auto_settings SET enabled=0, worker_ready=0, revision=revision+1
WHERE singleton=1 AND (enabled=1 OR worker_ready=1);
```

Tout redémarrage nécessite une nouvelle autorisation pour la révision alors active. Pour revenir à une ancienne version du portail, suspendre les réservations puis contrôler que la liste est vide après les reprises manuelles. Conserver le journal dans D1.

## Connexion supervisée à Skyline

Depuis `cloudflare-rebuild/skyline`, installer les dépendances avec `npm ci` puis lancer `node connect.mjs --supervised-login`. L’opérateur saisit ses accès uniquement dans Chrome sur la page de connexion du fournisseur. Un profil temporaire autorise une soumission. La vérification attend le retour au tableau de bord, puis ferme le navigateur. Un défi supplémentaire, une redirection de la requête de connexion ou une réponse incertaine interrompt le contrôle. Le connecteur ne lit ni solde ni mot de passe et ne conserve aucune session. Aucun dossier, document ou ordre n’est envoyé.

Sous Windows, ouvrir `skyline/Verifier-Skyline.cmd` pour vérifier la connexion et enregistrer le résultat en préproduction depuis le poste configuré. Le raccourci demande confirmation avant d’ouvrir Chrome. La variante `Verifier-Skyline.cmd --check` vérifie les fichiers locaux sans connexion.

La commande équivalente pour publier le résultat du contrôle dans le tableau de bord se lance depuis `cloudflare-rebuild/worker` avec un accès Wrangler à la préproduction.

```sh
node ../skyline/connect.mjs --supervised-login | node scripts/record-if-auto-check.mjs --remote-preview
```

Seule la déclaration locale d’une tentative soumise et fermée est acceptée. D1 enregistre un identifiant aléatoire, l’heure de réception et un résultat parmi `verified_closed` et `unconfirmed_closed`. Il s’agit du dernier contrôle de l’opérateur. Aucun accès permanent au compte n’est créé. La réservation fonctionne indépendamment de ce contrôle.

## Contrôles

Depuis `cloudflare-rebuild/worker`, avec les dépendances du projet et Node 24, exécuter les commandes suivantes.

```sh
npm run typecheck
npm run preflight
node --experimental-strip-types --test tests/if-auto.test.mjs
node --test ../skyline/login-only.test.mjs
npm run test:journey
```

Les répétitions utilisent des bases et des fichiers temporaires, sans sortie réseau. Le contrôle intégré du portail suit [les instructions de compilation](./portal/README.md). La variable de compilation facultative `IF_PORTAL_LOW_MEMORY=1` réduit la concurrence sur les machines à mémoire limitée.

Le contrôle facultatif du service utilise un secret aléatoire distinct, `IF_AUTO_PREVIEW_STATUS_SECRET`, composé de 32 octets encodés en hexadécimal minuscule. L’injecter uniquement dans les deux environnements de test concernés. Ne jamais l’inscrire dans Git ou dans la partie publique du portail. Sans secret, la route technique reste fermée. La clé de limitation des connexions ne peut pas être réutilisée à cette fin.

```sh
node scripts/if-auto-preview-status.mjs --remote-preview
```

Cette commande fait une seule lecture sur l’hôte de préproduction fixé dans le code. Elle refuse les redirections, les réponses non conformes et toute capacité d’action. Le portail utilise une session administrateur distincte sur `/api/admin/if-auto/status`. Un résultat positif indique uniquement que le service a lu la base.

## Avant toute émission

En préproduction isolée avec la réservation activée, le contrôle `node --experimental-strip-types scripts/smoke-preview-auth.mjs --remote-preview --original-server --if-auto` crée des identités, un reçu et un dossier fictifs. Il vérifie une confirmation répétée, la réservation, le refus de prise en charge concurrente, la reprise manuelle et les droits d’accès. Il nettoie ses propres données de test dans D1 et R2. La trace interne de la réservation libérée reste dans le journal. Aucune interaction avec Skyline n’est requise.

Remplacer `--if-auto` par `--if-auto-partner` pour que le partenaire fictif dépose lui-même le reçu. Le test vérifie aussi la confidentialité du suivi et le rejet d’une tentative de reprise par ce partenaire. Ajouter `--expect-skyline-check` après un contrôle réussi pour vérifier son affichage sans contacter le fournisseur. Sans ces options, le scénario conserve le dossier en traitement manuel par une affectation préalable.

L’accès unique automatisé au dossier, la vérification de l’identité et du produit, la preuve indépendante du débit, la validation des documents annuels et la finalisation dans R2 restent hors de cette version. Aucune commande de devis, d’achat ou d’émission n’est fournie. Toute émission réelle reste soumise à une validation distincte.
