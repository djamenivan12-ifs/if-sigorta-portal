# Cartographie des usages Supabase — IF Sigorta

Date de l'audit : 2026-12-24  
Branche d'audit : `migration/cloudflare-d1-audit`  
Base de comparaison du code : `develop`, commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`.

> Document statique basé sur l'arborescence du dépôt et les audits précédents. Ce n'est pas un relevé exhaustif de chaque appel dans le code et ne prouve pas que les remplacements Cloudflare sont implémentés. Aucun changement de production n'est effectué.

## 1. Points d'entrée Supabase confirmés dans l'arborescence

| Fichier | Rôle à préserver | Cible potentielle | Priorité |
|---|---|---|---|
| `lib/supabase/client.ts` | Client côté navigateur | Retirer/remplacer après migration de l'accès données | Haute |
| `lib/supabase/server.ts` | Client serveur et cookies/session | Adaptateur serveur + sessions | Critique |
| `lib/supabase/service.ts` | Accès privilégié serveur | Worker privé / accès D1 et R2 privilégié | Critique |
| `lib/supabase/readAll.ts` | Lecture paginée | Requêtes D1 paginées | Haute |
| `lib/supabase/collectRows.ts` | Collecte de lignes | Accès D1 avec limites et pagination explicites | Haute |
| `lib/supabase/listAllUsers.ts` | Liste des utilisateurs Auth | Export contrôlé et nouveau modèle d'identité | Critique |

## 2. Routes API qui nécessitent une revue d'accès aux données

### Demandes et suivi
- `app/api/requests/route.ts`
- `app/api/requests/[id]/payment/route.ts`
- `app/api/requests/[id]/payment-upload-url/route.ts`
- `app/api/requests/[id]/cancel/route.ts`
- `app/api/tracking/route.ts`
- `app/api/tracking/payment-receipt/route.ts`
- `app/api/tracking/payment-receipt-upload-url/route.ts`
- `app/api/tracking/policy/route.ts`

### Espace partenaire
- `app/api/partner/requests/route.ts`
- `app/api/partner/draft/route.ts`
- `app/api/partner/requests/[id]/payment/route.ts`
- `app/api/partner/requests/[id]/policy/route.ts`
- `app/api/partner/requests/upload-url/route.ts`
- `app/api/partner/requests/[id]/documents/[documentId]/route.ts`
- `app/api/partner/me/route.ts`
- `app/api/partner/insurance/price/route.ts`

### Administration, dossiers et documents
- `app/api/admin/requests/[id]/status/route.ts`
- `app/api/admin/requests/[id]/assign/route.ts`
- `app/api/admin/requests/[id]/claim/route.ts`
- `app/api/admin/requests/[id]/documents/[documentId]/route.ts`
- `app/api/admin/requests/[id]/policies/[policyId]/route.ts`
- `app/api/admin/requests/[id]/policy/route.ts`
- `app/api/admin/requests/[id]/policy-upload-url/route.ts`
- `app/api/admin/archives/[id]/route.ts`
- `app/api/admin/clients/[id]/notes/route.ts`
- `app/api/admin/clients/[id]/notes/[noteId]/route.ts`
- `app/api/admin/exports/dossiers/route.ts`
- `app/api/admin/search/route.ts`
- `app/api/admin/maintenance/route.ts`

### Comptabilité et partenaires
- `app/api/admin/accounting/insurance-companies/route.ts`
- `app/api/admin/accounting/insurance-companies/[id]/route.ts`
- `app/api/admin/accounting/insurance-deposits/route.ts`
- `app/api/admin/accounting/insurance-withdrawals/route.ts`
- `app/api/admin/accounting/insurance-rates/route.ts`
- `app/api/admin/accounting/insurance-rates/[id]/route.ts`
- `app/api/admin/accounting/nationality-grids/route.ts`
- `app/api/admin/accounting/refunds/route.ts`
- `app/api/admin/accounting/refunds/[id]/proof/route.ts`
- `app/api/admin/partners/route.ts`
- `app/api/admin/partners/[id]/route.ts`
- `app/api/admin/partners/prices/route.ts`
- `app/api/admin/partners/[id]/prices/route.ts`
- `app/api/admin/agents/route.ts`
- `app/api/admin/agents/[id]/route.ts`

### Notifications, tâches et configuration
- `app/api/admin/notifications/process/route.ts`
- `app/api/admin/notifications/retry/route.ts`
- `app/api/admin/notifications/diagnostics/route.ts`
- `app/api/cron/payment-reminders/route.ts`
- `app/api/webhooks/whatsapp/route.ts`
- `app/api/contact-settings/route.ts`
- `app/api/bank-settings/route.ts`
- `app/api/admin/settings/bank/route.ts`
- `app/api/admin/settings/contact/route.ts`
- `app/api/admin/settings/prices/route.ts`

Cette liste est un inventaire de routes à auditer, pas l'affirmation que chacune utilise directement Supabase. Vérifier chaque route avant d'écrire son adaptateur.

## 3. Bibliothèques métier à garder indépendantes du fournisseur

| Module | Responsabilité observée dans son nom / emplacement | Action de migration |
|---|---|---|
| `lib/insurance/decidePayment.ts` | Décision de paiement | Conserver les règles; remplacer la persistance transactionnelle |
| `lib/insurance/requestWorkflow.ts` | Workflow des demandes | Formaliser états et transitions, tests de non-régression |
| `lib/insurance/calculatePrice.ts`, `calculatePriceServer.ts` | Calcul de prix | Garder la logique métier pure si possible |
| `lib/insurance/savePriceRanges.ts`, `priceRanges.ts`, `validatePriceRanges.ts` | Grilles de prix | Transactions et validation D1 à définir |
| `lib/insurance/prepareDocumentCopy.ts` | Copies de documents temporaires | Reconcevoir avec R2, rétention et état idempotent |
| `lib/notifications/processOutbox.ts` | Traitement de la file de notifications | Worker + Cron Trigger, reprise idempotente |
| `lib/archives/read.ts`, `lib/archives/worker.ts` | Archives annulées | Préserver manifeste, intégrité et règles de conservation |
| `lib/security/verifyStoredDocument.ts`, `fileSignature.ts` | Validation des fichiers | Garder contrôles taille, signature, type et accès |
| `lib/security/rateLimit.ts` | Limitation de débit | KV/D1/solution durable selon atomicité requise |
| `lib/auth/getVerifiedUser.ts`, `requireApiRole.ts`, `requireApiPartner.ts`, `requireRole.ts`, `requirePartner.ts` | Identité et autorisation | Refaire avant migration des routes protégées |

## 4. Cible recommandée par responsabilité

| Responsabilité actuelle | Cible proposée | Point bloquant |
|---|---|---|
| Données relationnelles | D1 | DDL SQLite, clés étrangères, transactions, concurrence et requêtes PostgreSQL à réécrire |
| Documents privés | R2 privé | Clés d'objet, liens temporaires, contrôle d'accès, rétention et résidence des données |
| Identité et sessions | Choix séparé, à valider | Supabase Auth ne se remplace pas par une simple table `users`; reset, sessions, MFA et rôles doivent être traités |
| API serveur | Workers / runtime Next compatible à confirmer | Toutes les routes doivent être testées dans le runtime cible |
| Tâches planifiées | Cron Triggers | Reprise, verrous, idempotence et observabilité |
| Notifications | Worker + outbox D1 | Garder les langues fr/en/tr, reprises, statuts et clés d'idempotence |

## 5. Ordre d'implémentation proposé

1. **Inventaire automatique** : rechercher chaque import Supabase, appel `.from(`, `.rpc(`, Auth et Storage; associer chaque occurrence à une route/module et une table.
2. **Contrats d'accès** : définir des interfaces de dépôt pour demandes, clients, paiements, documents, comptabilité et notifications.
3. **Schéma D1** : créer des migrations SQLite distinctes; ne pas copier le SQL PostgreSQL à l'identique.
4. **Tests de règles** : doublons de demandes, paiements/remboursements, grilles tarifaires, autorisations partenaire, notifications et archivage.
5. **R2** : commencer par un test synthétique non sensible; aucune copie de données personnelles avant validation juridique et résidence des données.
6. **Double lecture en environnement de test** : comparer les résultats sans écriture en production.
7. **Bascule contrôlée** : seulement après sauvegarde vérifiée, répétition de migration, test de restauration et autorisation explicite.

## 6. Contrôles d'acceptation minimum

- Une session admin, agent, partenaire et client ne peut accéder qu'à ses ressources autorisées.
- Un dossier dupliqué respecte la période, la durée, l'identifiant normalisé et l'exclusion des dossiers annulés.
- Le paiement et le remboursement restent atomiques; les remboursements cumulés ne dépassent jamais le paiement encaissé.
- Les reçus et polices gardent une intégrité vérifiée et des liens privés temporaires.
- Les tâches planifiées peuvent être relancées sans doublon.
- Les archives annulées et l'historique comptable ne sont pas effacés par la rétention des documents temporaires.
- Le comportement des langues fr/en/tr est conservé.
- Les exports et pages de recherche respectent pagination, limites et périmètre d'autorisation.
- Les erreurs d'accès, de quota et de stockage sont visibles dans les logs sans données personnelles sensibles.

## 7. Hors périmètre de ce commit

- Aucun appel API de production modifié.
- Aucun fichier client supprimé, déplacé ou copié.
- Aucun schéma Supabase ou Cloudflare modifié.
- Aucun déploiement ou merge effectué.
- Aucune affirmation que le nouveau système Cloudflare est déjà fonctionnel.
