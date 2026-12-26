# Audit des routes de comptabilité et rapports

Date de revue : 2026-12-24  
Branche source examinée : `develop`  
Branche de documentation : `migration/cloudflare-d1-audit`

## Portée et limites

Revue statique des routes et modules ci-dessous. Ce document ne prouve pas que les flux ont été exécutés en production et ne remplace pas une comparaison exhaustive de toutes les fonctions PostgreSQL. Aucune donnée ni configuration de production n'a été modifiée.

Fichiers examinés :
- `app/api/admin/accounting/insurance-companies/route.ts`
- `app/api/admin/accounting/insurance-companies/[id]/route.ts`
- `app/api/admin/accounting/insurance-deposits/route.ts`
- `app/api/admin/accounting/insurance-withdrawals/route.ts`
- `app/api/admin/accounting/insurance-rates/route.ts`
- `app/api/admin/accounting/insurance-rates/[id]/route.ts`
- `app/api/admin/accounting/nationality-grids/route.ts`
- `app/api/admin/accounting/refunds/route.ts`
- `app/api/admin/accounting/refunds/[id]/proof/route.ts`
- `app/api/admin/reports/monthly/route.ts`
- `lib/accounting/api.ts`
- `lib/accounting/validation.ts`

## Comptabilité

### Assureurs et grilles tarifaires

- La lecture des assureurs est réservée au rôle `admin`, utilise le client Supabase service-role et renvoie `Cache-Control: no-store`.
- Les créations/modifications d'assureurs et les mutations de grilles passent par le helper commun `accountingMutation`, qui authentifie le rôle admin, valide les données côté serveur, puis appelle le RPC `accounting_write` avec l'action, le payload et l'identifiant de l'acteur.
- Les modifications d'assureur et de tarif transmettent une version attendue, ce qui permet au RPC de détecter les conflits de concurrence.
- La validation des grilles limite le lot à 1–100 tranches, contrôle les âges, les montants à deux décimales, trie les tranches et rejette les chevauchements côté API. Le RPC et les contraintes SQL restent nécessaires pour garantir ces règles contre les appels concurrents.
- Les dépôts exigent un montant positif, une date, un identifiant d'opération UUID et un assureur. Les retraits appliquent des contrôles similaires et exigent un motif. L'annulation d'un retrait utilise une opération dédiée.
- Les erreurs du RPC sont traduites en réponses HTTP explicites, notamment conflit de solde/données, doublon, conflit de version, ligne introuvable ou migration SQL manquante.
- La route `nationality-grids` est volontairement désactivée et répond HTTP 410 : les grilles standard doivent être utilisées.

### Remboursements et justificatifs

- La création et la correction/annulation d'un remboursement sont réservées à l'admin.
- La création valide paiement UUID, opération UUID, montant positif à deux décimales, date, méthode, motif et référence. Un justificatif facultatif est limité à 4 MiB et son type est détecté à partir de la signature du fichier (PDF/JPEG/PNG).
- Le chemin du justificatif est déterministe à partir de l'acteur, de l'opération et du SHA-256. Cela rend une répétition du même upload plus sûre. Si le RPC retourne une erreur incertaine, le code ne supprime pas le justificatif, car la transaction peut avoir été validée malgré la réponse.
- L'écriture comptable est confiée à `record_client_refund`; l'annulation à `void_client_refund`. Les invariants financiers doivent rester imposés dans les fonctions SQL/contraintes, pas uniquement dans l'API.
- La lecture du justificatif est admin-only, tente la table courante puis les archives financières, et produit une URL signée d'une minute depuis le bucket privé `refund-proofs`.

## Rapport mensuel PDF

- La route vérifie la session Supabase avec `auth.getUser()` et autorise uniquement les rôles `admin` et `agent`.
- L'année et le mois sont validés. La période de début est calculée à minuit, fuseau `+03:00` (Turquie), et le libellé utilise `Europe/Istanbul`.
- Le rapport appelle `loadMonthlyDashboard`; les agents voient le périmètre des dossiers qui leur sont actuellement attribués, tandis que l'admin voit le périmètre global selon le libellé du rapport.
- Le PDF présente les dossiers créés, paiements confirmés, encaissements confirmés, polices disponibles, durées, paiements refusés et dossiers annulés. Les encaissements sont calculés à partir des paiements confirmés via `totalPayments`.
- La route utilise `pdf-lib` et le runtime Node.js. Ce point doit être pris en compte lors du portage éventuel vers Workers, dont le runtime et les bibliothèques disponibles diffèrent.

## Conséquences pour D1/R2/Workers

1. **Comptabilité atomique :** porter `accounting_write`, `record_client_refund` et `void_client_refund` exige des transactions D1 et des tests de concurrence/idempotence. Ne pas remplacer ces RPC par une suite de requêtes indépendantes.
2. **Idempotence :** conserver les UUID d'opération et la gestion explicite des conflits. Tester les doubles soumissions, délais réseau et réponses incertaines.
3. **Concurrence et invariants :** tester les soldes d'assureur, les retraits, les tranches tarifaires qui se chevauchent, les remboursements cumulés et les versions concurrentes.
4. **Justificatifs :** le bucket `refund-proofs` est privé. Un portage R2 doit conserver autorisation admin, contrôle de signature et taille, noms non devinables, liens signés de courte durée et cohérence DB/objet. Le contrôle KVKK/résidence doit précéder toute copie de documents personnels.
5. **Récupération après erreur :** l'upload du justificatif peut réussir alors que le RPC échoue ou que la réponse est incertaine. Prévoir une procédure de réconciliation plutôt que supprimer automatiquement l'objet.
6. **Rapports :** reproduire exactement le périmètre agent/admin, les statuts comptabilisés et le fuseau horaire. Vérifier aussi les bornes temporelles et le calcul des encaissements avant de changer le moteur PDF.
7. **RLS et service-role :** les routes comptables s'appuient sur une vérification explicite du rôle avant d'utiliser le client service-role. La migration doit préserver cette barrière et ne pas exposer directement D1/R2 au navigateur.

## Vérifications encore nécessaires

- Comparer le code exact des RPC `accounting_write`, `record_client_refund` et `void_client_refund` avec les contraintes et triggers live, puis établir des tests de parité.
- Examiner `loadMonthlyDashboard`, `totalPayments` et les lecteurs comptables pour vérifier filtres, pagination, arrondis et bornes de période.
- Exécuter les tests automatisés disponibles dans un environnement isolé et consigner les résultats; la présente revue est statique.
- Ne pas fusionner cette branche d'audit ni déployer sur la base de ce seul document.
