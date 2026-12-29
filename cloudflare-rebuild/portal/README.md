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

## Écarts et limites avant mise en service

- La préproduction interdit les envois externes. Les notifications sont mises en attente. Le rafraîchissement des files se fait toutes les 30 secondes et au retour sur l’onglet.
- Le stockage des anciennes pièces reste différé. Les références historiques ne doivent jamais être utilisées comme liens publics.
- La comptabilité conserve les opérations actives en D1. Les instantanés d’archives ne doivent jamais doubler les montants. Les extensions historiques de tarifs par nationalité, des événements assureur et de la date initiale de capture ne sont pas disponibles dans cette base. Le calcul d’origine des tarifs actuels ignore la nationalité.
- Le dépôt contient encore la référence historique et ses tests SQL. Le manifeste, les routes et les ressources générées pour le Worker sont distincts. Le site de test n’appelle pas Supabase.
- Avant une mise en production, vérifier les données réellement reprises et les habilitations, les intégrations externes, la configuration de la banque, les parcours complets dans les navigateurs et le retour arrière. Cette configuration est limitée à la préproduction.
