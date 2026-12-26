# Prototype D1 synthétique — résultats du premier test

**Branche :** `migration/cloudflare-d1-audit`  
**Nature :** prototype isolé, aucune donnée réelle  
**Schéma :** `prototypes/d1-synthetic/0001_schema.sql`  
**Tests :** `tests/d1-synthetic-prototype.test.cjs`  
**Commande :** `npm run test:d1-synthetic`

## Périmètre

Ce prototype illustre trois propriétés qui doivent être prouvées avant de transposer une mutation métier vers D1 :

- transition d'état conditionnelle avec version optimiste ;
- journal d'opérations idempotent, avec rejet d'une même clé réutilisée pour un contenu différent ;
- mutation, journal et événement regroupés dans une transaction afin d'éviter un résultat partiel.

Les noms de tables et les statuts sont synthétiques. Ce n'est ni le schéma de production, ni une implémentation raccordée à l'application IF Sigorta. Le rôle `client` est volontairement refusé dans cet exemple isolé ; cela ne remplace pas l'audit des autorisations réelles.

## Résultat local

Les six tests du prototype SQLite ont réussi :

1. première confirmation : état + journal + événement ;
2. répétition identique : aucun doublon ;
3. réutilisation de clé avec un autre hash : rejet ;
4. transition invalide : aucune écriture partielle ;
5. rôle non autorisé dans le prototype : rejet avant écriture ;
6. contrainte de clé étrangère : rejet d'une opération sans dossier.

Commande locale utilisée pour vérifier le comportement SQLite : `node --experimental-sqlite --test tests/d1-synthetic-prototype.test.cjs`. Le script de test est ensuite exposé par `npm run test:d1-synthetic`.

## Limites — non validé pour la production

- Ces tests utilisent SQLite local via `node:sqlite`, pas un binding D1 déployé.
- Aucune preuve n'est encore fournie pour les transactions `D1Database.batch()`, les workers concurrents, les reprises après interruption, ou la cohérence D1/R2.
- Le test ne migre ni n'écrit dans Supabase, Cloudflare, Vercel ou le stockage de documents.
- Il ne prouve pas la conformité KVKK, la résidence des données, ni la parité des règles métier réelles.

## Prochaine porte de validation

Rejouer ce scénario dans une base D1 jetable avec le runtime Cloudflare, puis ajouter des tests d'interruption/concurrence et un test d'accès objet côté serveur. Ne pas utiliser ce prototype comme migration de production ni activer une bascule avant la réconciliation complète du schéma et l'approbation du plan de retour arrière.
