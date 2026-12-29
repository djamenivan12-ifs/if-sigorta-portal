# IF Sigorta · application Next.js d’origine

La référence de l’interface est le déploiement Next.js du commit `4749d6167250fa1f7e48794e11a9f8bee661ea55` de `develop`. Les pages, le routage App Router, les composants React, les icônes, les photos, les traductions et les styles proviennent du dépôt. La version complète de test est sur [Cloudflare Workers](https://if-sigorta-next-preview.djamenivan12.workers.dev). Utiliser uniquement des identités et des documents fictifs.

## Exécution

- `server/stage-server.mjs` prépare un répertoire isolé à partir des pages et de leurs imports. Il raccorde les lectures serveur à D1. Les anciennes routes `app/api` et les bibliothèques de connexion historiques sont exclues du déploiement. Les fichiers génériques de pagination et d’énumération sont réutilisés.
- `server/session.ts` redemande au service d’authentification la validité du cookie pour le rendu en cours. Les écrans privés vérifient le rôle. Les requêtes de données appliquent ensuite le périmètre de cet utilisateur.
- `server/records.ts`, `queries.ts` et `server.ts` traduisent les requêtes de lecture et les montants entiers de D1 vers les champs utilisés par les pages d’origine. Les écritures transitent par l’API de préproduction ou des transactions D1 conditionnelles.
- `server/contracts.mjs` et `writes.mjs` adaptent les formulaires. Les documents sont servis par le Worker API et le stockage R2 privé. Aucun client R2 ni identifiant d’administration n’est livré au navigateur.
- Le premier lien d’essai redirige vers cette application. Le domaine public et son Worker suivent un déploiement distinct.

## Vérification reproductible

Node 24 est utilisé pour les essais. La version isolée de Next.js est 16.5.3 pour la compatibilité avec OpenNext Cloudflare 1.21.2. Le manifeste historique de la racine reste disponible pour ses tests de non-régression.

Depuis la racine, sous PowerShell, avec un dossier de préparation vide ou marqué par le script

```powershell
$env:IF_PORTAL_BUILD = Join-Path (Get-Location) 'cloudflare-rebuild/portal/.build/server'
node cloudflare-rebuild/portal/server/stage-server.mjs $env:IF_PORTAL_BUILD --prepare
npm ci --ignore-scripts --prefix $env:IF_PORTAL_BUILD
npm ci --prefix cloudflare-rebuild/worker
node cloudflare-rebuild/portal/server/stage-server.mjs $env:IF_PORTAL_BUILD
Push-Location $env:IF_PORTAL_BUILD
node node_modules/@opennextjs/cloudflare/dist/cli/index.js build
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --minify
Pop-Location
node --experimental-strip-types cloudflare-rebuild/portal/server/verify.mjs $env:IF_PORTAL_BUILD
node --experimental-strip-types cloudflare-rebuild/worker/scripts/rehearse-local.mjs --original-server
```

Les contrôles de présentation comparent le JSX des fichiers utilisés, les logos, l’image d’accueil et les styles à la révision d’origine. Ils exigent l’historique Git de cette révision. Les essais locaux utilisent Miniflare avec les migrations D1, un compartiment R2 temporaire et les communications externes bloquées. Le contrôle GitHub ne publie rien.

Pour une préproduction déjà déployée, les scripts `smoke-preview-requests.mjs`, `smoke-preview-partner.mjs` et `smoke-preview-auth.mjs` acceptent `--remote-preview --original-server` depuis `cloudflare-rebuild/worker`. Ils contrôlent les identifiants des ressources, créent leurs propres données synthétiques et les retirent après les vérifications. Aucun domaine arbitraire n’est accepté.

## Simulation du domaine principal

Le profil `--candidate` intègre l’API et le portail Next.js au même Worker. Il reprend la configuration du Worker actuel, sa vérification du domaine, son interrupteur D1, ses stockages privés et son horaire de maintenance. Il ne crée aucune route DNS. Le rendu Next.js reçoit uniquement les ressources statiques, D1 et une interface interne pour les appels autorisés. Le secret et le stockage privé restent dans le service.

Garder deux répertoires distincts. Pour tester cette variante depuis la racine, avec les dépendances du Worker déjà installées, utiliser les commandes suivantes qui ne publient rien.

```powershell
$env:IF_PORTAL_BUILD = Join-Path (Get-Location) 'cloudflare-rebuild/portal/.build/candidate'
node cloudflare-rebuild/portal/server/stage-server.mjs $env:IF_PORTAL_BUILD --candidate --prepare
npm ci --ignore-scripts --prefix $env:IF_PORTAL_BUILD
node cloudflare-rebuild/portal/server/stage-server.mjs $env:IF_PORTAL_BUILD --candidate
Push-Location $env:IF_PORTAL_BUILD
node node_modules/@opennextjs/cloudflare/dist/cli/index.js build
Pop-Location
node cloudflare-rebuild/portal/server/transition.mjs $env:IF_PORTAL_BUILD
Push-Location $env:IF_PORTAL_BUILD
node node_modules/wrangler/bin/wrangler.js deploy --dry-run --minify --outdir=.candidate-worker
Pop-Location
node --experimental-strip-types cloudflare-rebuild/portal/server/verify.mjs $env:IF_PORTAL_BUILD
node --experimental-strip-types cloudflare-rebuild/worker/scripts/rehearse-local.mjs --candidate
```

Cette simulation charge dans Miniflare le fichier compilé par Wrangler, crée une base et un stockage temporaires, puis coupe toutes les communications extérieures. Elle vérifie notamment la fermeture de l’accès aux pages et aux images, les redirections, les feuilles de style, la connexion et la lecture du nouveau dossier dans le tableau de bord. GitHub teste les deux profils sans identifiants Cloudflare.

### Transition depuis la version du 28 décembre

Les trois profils partagent le code compilé, les ressources et les contrôles d’accès. Les fichiers de la version de repli proviennent du commit `bd44661`. Leurs noms sont limités à une liste explicite. Après validation de chaque étape, la suivante peut être activée sans modifier le DNS.

1. Avec `wrangler.assets.jsonc`, conserver le site en place et distribuer les ressources des deux versions. Vérifier les douze fichiers existants et le contenu des nouveaux fichiers JavaScript et CSS avant d’ouvrir les routes.
2. Avec `wrangler.routes.jsonc`, ouvrir les pages originales en conservant l’accueil précédent. Vérifier les cinq étapes, les connexions, le suivi et les redirections privées. L’étape 2 doit renvoyer sa propre page et les fichiers nécessaires doivent rester disponibles.
3. Avec `wrangler.jsonc`, activer l’accueil d’origine. Vérifier de nouveau les ressources partagées, le catalogue, les tarifs et les contrôles d’accès. Les anciens onglets conservent l’accès à leurs fichiers et à l’API de gestion avec contrôle de version.

En cas d’échec, restaurer le déploiement public précédant la transition. Chaque phase est une version du même Worker. Aucune phase ne modifie la base, le stockage ou le DNS pour activer l’interface.

Avant publication, relire les compteurs de `scripts/release-audit.sql` et enregistrer la version active du Worker `if-sigorta-api`. Conserver la route existante du domaine principal, l’IBAN, les habilitations, le secret et les fichiers existants. Aucun réimport ni changement DNS n’est nécessaire. Après publication autorisée, vérifier en lecture seule les pages originales, les protections des espaces privés, le catalogue, le tarif et la disponibilité des réglages publics. En cas d’échec, revenir à la version du Worker relevée juste avant la publication, puis revérifier les routes et les compteurs sans restaurer une ancienne copie de D1 ou R2.

## Écarts et limites avant mise en service

- La préproduction interdit les envois externes. Les notifications sont mises en attente. Le rafraîchissement des files se fait toutes les 30 secondes et au retour sur l’onglet.
- Le stockage des anciennes pièces reste différé. Les références historiques ne doivent jamais être utilisées comme liens publics.
- La comptabilité conserve les opérations actives en D1. Les instantanés d’archives ne doivent jamais doubler les montants. Les extensions historiques de tarifs par nationalité, des événements assureur et de la date initiale de capture ne sont pas disponibles dans cette base. Le calcul d’origine des tarifs actuels ignore la nationalité.
- Le dépôt contient encore la référence historique et ses tests SQL. Le manifeste, les routes et les ressources générées pour le Worker sont distincts. Le site de test n’appelle pas Supabase.
- Les envois externes restent désactivés sur les deux profils. La confirmation du règlement est toujours une action de l’équipe après examen du justificatif.
