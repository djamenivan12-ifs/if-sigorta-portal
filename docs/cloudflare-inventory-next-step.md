# IF Sigorta — étape 2 : inventaire vérifiable avant migration D1/R2

Date: 2026-12-27
Branche: `migration/cloudflare-d1-audit`
Type de changement: documentation de planification uniquement.

## Résultat de cette étape

L’audit initial est conservé. Cette étape formalise un inventaire répétable et les livrables nécessaires avant toute modification du code applicatif. Elle ne prétend pas que l’inventaire exhaustif des call sites ou du schéma de production a déjà été exécuté.

## Contrat de sécurité

- Ne pas toucher à la base Supabase de production, aux objets de stockage, au DNS ou au déploiement pendant l’inventaire.
- Ne pas recopier de données personnelles, de documents d’identité, de reçus, de polices ou de secrets dans les rapports.
- Ne pas fusionner en bloc `feature/storage-optimization` : la branche a été identifiée comme divergente.
- Ne pas considérer D1 comme un remplacement direct de Postgres/RPC, ni R2 comme un remplacement direct des URL signées Supabase.
- Toute opération de production doit attendre un export sauvegardé, une réconciliation démontrée, une restauration répétée et une autorisation explicite.

## 1. Inventaire des appels Supabase

Exécuter depuis une copie locale propre de cette branche, sans fichier d’environnement de production dans le rapport :

```powershell
git status --short
git rev-parse HEAD
git grep -n -I -E 'createClient|createServerClient|createBrowserClient|supabase\.from|supabase\.rpc|storage\.from|auth\.getUser|auth\.getSession' -- app lib components middleware.ts proxy.ts
```

Le cas échéant, adapter la liste de chemins à l’arborescence présente. Conserver les résultats dans un fichier local ignoré par Git, puis agréger uniquement les chemins de fichiers, noms de méthodes et catégories d’opérations. Ne pas inclure les valeurs d’environnement, cookies, tokens, URL signées ou données de dossiers.

Classer chaque appel par : lecture publique, lecture authentifiée, écriture métier, authentification/session, stockage privé, notification externe, tâche planifiée, administration privilégiée.

## 2. Inventaire des migrations PostgreSQL

```powershell
git ls-files 'supabase/migrations/*.sql' 'migrations/*.sql' 'database/*.sql'
git grep -n -I -E 'CREATE TABLE|CREATE TYPE|CREATE FUNCTION|CREATE TRIGGER|CREATE POLICY|ENABLE ROW LEVEL SECURITY|pg_cron|btree_gist|FOR UPDATE|pg_advisory' -- '*.sql'
```

Pour chaque objet, noter : dépendances, invariants métier, rôle autorisé, atomicité requise, stratégie d’idempotence et test existant. Ne pas convertir mécaniquement PL/pgSQL, JSONB, verrous ou contraintes d’exclusion vers SQLite.

## 3. Inventaire des documents privés

Recenser les opérations d’upload, de vérification de signature, de téléchargement, de copie, de suppression, d’archivage et de génération de liens. Pour chaque flux, documenter le contrôle d’accès, le propriétaire du dossier, les limites de taille/type, le calcul de hash et la durée de validité de l’accès.

Pour la future migration R2, produire un manifeste sans contenu de fichier comprenant : identifiant technique non sensible, clé source, clé cible, taille, SHA-256, référence métier non directement identifiante et statut de vérification. Conserver la source tant que chaque objet n’a pas été vérifié et que la restauration n’a pas été répétée.

## 4. Prototype D1 sans données réelles

Après l’inventaire, créer un prototype isolé contenant uniquement des données synthétiques. Commencer par une lecture simple et des tests de séparation des rôles. Ajouter ensuite des opérations transactionnelles idempotentes et les tests de concurrence. Ne pas créer de schéma de migration supposé correspondre à la production tant que les migrations, contraintes et relations réelles n’ont pas été lues intégralement.

## 5. Conditions de sortie de cette étape

- Liste des appels Supabase avec chemin et catégorie, sans secret ni donnée client.
- Graphe des tables, RPC, triggers, politiques RLS et tâches planifiées.
- Matrice des autorisations admin/agent/partenaire/client.
- Inventaire des flux documentaires et limites de sécurité.
- Liste des incompatibilités PostgreSQL/SQLite et stratégie de remplacement testée.
- Résultats des tests sur données synthétiques et procédure de restauration documentée.

## Statut

Cette étape ne modifie aucun comportement applicatif et ne constitue pas une migration de production. Les éléments nécessitant un accès local, à l’environnement Cloudflare ou à la base de production restent explicitement non vérifiés tant que les contrôles correspondants ne sont pas exécutés.
