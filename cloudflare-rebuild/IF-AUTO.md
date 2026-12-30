# IF AUTO sur Cloudflare

## Périmètre

Le tableau de bord `/admin/if-auto` lit les compteurs D1 de l’environnement courant. La session est contrôlée par le portail et de nouveau par le Worker. Seuls les administrateurs peuvent les consulter. La page affiche une indisponibilité explicite si la base ou la migration manque. Une erreur ne doit jamais être présentée comme une file vide.

L’interface de référence provient de `feature/if-auto-admin-preview`. La préparation du portail remplace son écran statique par `portal/server/if-auto-page.tsx`. La branche historique et les modifications locales de l’opérateur Skyline restent séparées. Le contrôle en lecture seule reprend le protocole `if-auto-preview-v1`. Il fonctionne sans Vercel, sans Supabase et sans accès à Skyline.

## Lecture du tableau de bord

Le total couvre les dossiers au statut `payment_confirmed`. Une demande quitte le tableau quand la préparation commence ou quand son statut change. Ce compteur ne représente ni le nombre d’assurances vendues ni le solde de l’assureur.

La migration additive `0031_if_auto_observation.sql` installe deux réglages fermés par défaut. Aucun bouton ni aucune opération HTTP ne les ouvre. Avec les deux réglages actifs en simulation, une nouvelle transition de `payment_review` à `payment_confirmed` peut produire une seule observation par dossier. La décision de paiement doit correspondre au dossier, au paiement, à son auteur et aux dates de dépôt et de validation. Le montant doit être positif et identique au montant calculé. Les anciens dossiers restent hors file. Un changement de réglage incrémente la révision et retire les anciennes observations du compteur.

Chaque dossier exclu est classé une fois. Les affectations humaines, les polices ou coûts déjà enregistrés, les paiements incomplets, les remboursements même annulés et les accès partenaires inactifs restent sous contrôle humain. Les conditions sont relues à chaque consultation. Le journal conserve les identifiants internes nécessaires au rapprochement et le montant au moment du contrôle. Il ne conserve ni copie du passeport ni document.

La file est uniquement disponible pour observation. Elle ne réserve aucun dossier, ne contacte pas l’assureur, ne déclenche aucun débit, ne dépose aucun document et n’envoie aucune notification. L'équipe poursuit le traitement manuel des dossiers.

## Contrôles

Depuis `cloudflare-rebuild/worker`, avec les dépendances du projet et Node 24, exécuter les commandes suivantes.

```sh
npm run typecheck
npm run preflight
node --experimental-strip-types --test tests/if-auto.test.mjs
npm run test:journey
```

Les répétitions utilisent des bases et des fichiers temporaires, sans sortie réseau. Le contrôle intégré du portail suit [les instructions de compilation](./portal/README.md). La variable de compilation facultative `IF_PORTAL_LOW_MEMORY=1` réduit la concurrence sur les machines à mémoire limitée.

Le contrôle facultatif du service utilise un secret aléatoire distinct, `IF_AUTO_PREVIEW_STATUS_SECRET`, composé de 32 octets encodés en hexadécimal minuscule. L’injecter uniquement dans les deux environnements de test concernés. Ne jamais l’inscrire dans Git ou dans la partie publique du portail. Sans secret, la route technique reste fermée. La clé de limitation des connexions ne peut pas être réutilisée à cette fin.

```sh
node scripts/if-auto-preview-status.mjs --remote-preview
```

Cette commande fait une seule lecture sur l’hôte de préproduction fixé dans le code. Elle refuse les redirections, les réponses non conformes et toute capacité d’action. Le portail utilise une session administrateur distincte sur `/api/admin/if-auto/status`. Un résultat positif indique uniquement que le service a lu la base.

## Avant toute émission

La réservation exclusive et sa reprise en cas d’interruption, l’accès unique au dossier, la vérification de l’identité et du produit, la preuve indépendante du débit, la validation des documents annuels et la finalisation dans R2 restent à raccorder et à tester sur cette architecture. Les contrôles de l’ancien pilote Skyline sont conservés comme référence. Ne jamais relancer un achat dont le résultat est incertain. Toute émission réelle reste soumise à une validation distincte.
