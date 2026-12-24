# Cloudflare parity matrix — IF Sigorta

**Statut : audit préparatoire, non exécuté en production.** Cette matrice croise l'inventaire SQL en lecture seule du projet Supabase `ozsvvvuoxberghwhcect`, les audits de migration déjà présents et les responsabilités métier connues. Elle n'est pas un schéma D1 prêt à déployer : les types, contraintes, index, permissions effectives et comportements doivent être vérifiés contre un export complet du schéma avant toute migration.

## Légende
- **À porter** : données ou comportement métier qui doivent rester disponibles.
- **Conception** : choisir une implémentation D1/Workers/R2; ne pas traduire mécaniquement du PL/pgSQL.
- **À confirmer** : rôle exact, dépendances ou volume à valider avant de coder.
- **Bloquant** : ne pas basculer avant tests et décision explicite.

## Matrice des 44 tables publiques observées

| Domaine | Tables observées | Cible / règle de parité | Priorité |
|---|---|---|---|
| Clients et géographie | `clients`, `provinces`, `districts`, `neighborhoods`, `client_notes` | D1; préserver IDs, relations géographiques, historique et notes. Vérifier règles de suppression et unicité. | Haute |
| Demandes et parcours | `insurance_requests`, `request_notes`, `activity_logs`, `insurer_request_events`, `workflow_operations` | D1; préserver états, événements, acteur, idempotence et historique. Les événements ne doivent pas disparaître lors d'un changement de statut. | Critique |
| Partenaires et agents | `partners`, `partner_request_drafts`, `partner_submission_operations`, `partner_price_ranges`, `agent_profiles` | D1; reproduire contrôle d'appartenance et rôles côté Worker, pas uniquement dans l'interface. Vérifier chaque accès partenaire croisé. | Critique |
| Paiements et remboursements | `payments`, `payment_decision_operations`, `client_refunds` | D1; idempotence des décisions, historique de remboursement immuable/annulable selon règles existantes, somme remboursée ≤ montant encaissé et sérialisation concurrente. | Critique |
| Tarification et assureurs | `insurance_companies`, `insurance_prices`, `insurance_price_ranges`, `insurance_cost_rates`, `insurance_cost_rate_history`, `insurance_nationality_rates` | D1; conserver codes assureur immuables, historique des tarifs, dates d'effet et absence de chevauchement des plages actives. Remplacer la contrainte GiST par validation transactionnelle/écriture sérialisée. | Critique |
| Polices et renouvellements | `insurance_policies`, `insurance_renewals` | Métadonnées en D1; fichiers en R2 après revue KVKK et règles d'accès. Préserver adoption des documents préparés, liens à la demande et dates de couverture. | Critique |
| Documents et préparation | `uploaded_documents`, `document_preparations`, `if_document_copy_cleanup_log`, `if_document_copy_cleanup_tokens` | Métadonnées/états en D1, objets en R2; réimplémenter validation des chemins, taille/type/signature, adoption atomique, leases et nettoyage. Ne jamais supprimer un objet encore référencé. | Critique / bloquant |
| Archivage des demandes annulées | `cancelled_request_archives`, `cancelled_archive_files`, `cancelled_archive_queue`, `cancelled_archive_tokens` | Manifestes et files en D1; archives et pièces en stockage privé R2. Conserver SHA-256, token à usage unique/expiration, reprises de bail et interdiction de réutiliser un ID archivé. | Critique / bloquant |
| Notifications et rappels | `notification_outbox`, `payment_reminders` | D1 + Workers Cron/Queues; conserver claim/lease, retries, idempotence, langue fr/en/tr et fin de traitement. Vérifier que les tâches désactivées ne sont pas réactivées par accident. | Haute |
| Comptabilité | `accounting_operations`, `accounting_capture_metadata`, `bank_settings`, `bank_settings_history`, `insurance_company_deposits`, `insurance_company_withdrawals` | D1; conserver opérations/idempotence, acteur, snapshots et historique bancaire. Valider les totaux et soldes à dates passées contre Supabase. | Critique |
| Limitation d'abus et paramètres | `api_rate_limits`, `contact_settings` | D1 ou Cloudflare-native selon besoins; hacher les identifiants, conserver les fenêtres de limitation et ne pas exposer les paramètres privés. | Haute |
| Autres opérations de paiement | `accounting_operations`, `payment_decision_operations` | Voir domaines comptabilité/paiement; ces tables sont des journaux d'opérations et ne doivent pas être recréées comme simples logs non transactionnels. | Critique |

**Contrôle de comptage :** les 44 tables distinctes retournées par `information_schema.tables` sont réparties ci-dessus par domaine fonctionnel. Les tables répétées dans plusieurs lignes (opérations comptables/paiement) sont des renvois explicatifs, pas des tables supplémentaires.

## Routines et déclencheurs à remplacer explicitement

| Comportement PostgreSQL observé/documenté | Cible recommandée | Test d'acceptation minimal |
|---|---|---|
| Création directe/partenaire et recherche de doublon (`create_direct_request`, `create_partner_request`, `find_same_insurance_request`) | Worker + transaction D1; conserver la règle même client + même période, exclusion des demandes annulées et contrôle partenaire | Deux requêtes concurrentes identiques : une seule demande active; partenaire A ne peut pas créer pour B |
| Décision de paiement (`decide_payment`) et opérations idempotentes | Worker + clé d'opération persistée D1 | Rejouer la même clé ne produit ni double changement ni double notification |
| Tarification et historique (`accounting_rate_history_trigger`, `enforce_nationality_request_cost`, routines de grille) | Validations de domaine dans Worker et transaction D1 | Tarif effectif cohérent; historique append-only; aucun chevauchement actif |
| Adoption de documents/polices (`adopt_prepared_document`, `adopt_insurance_policies`, triggers d'adoption) | Worker orchestrant D1 + stockage; état atomique et compensations explicites | Réessai après timeout ne duplique pas l'adoption; aucun chemin non validé n'est accepté |
| Nettoyage (`claim_document_cleanup`, `finish_document_cleanup`) | Cron Worker/Queues + D1 lease + API R2 | Nettoyage rejouable, références protégées, résultat journalisé; test sur copies uniquement |
| Archives annulées (`claim_cancelled_archives`, `finalize_cancelled_archive`, `consume_cancelled_archive_token`, dispatch) | Worker Cron/Queue + R2 privé + manifestes D1 | SHA-256 vérifié, token expiré/réutilisé refusé, reprise après panne, ID archivé non réutilisable |
| Notifications/rappels (`claim_notifications`, `finish_notification`, `claim_payment_reminders`) | Worker Cron/Queues; leases, retry/backoff et clés d'idempotence | Un seul envoi logique même si le job est livré plusieurs fois; langues fr/en/tr |
| Limitation d'API (`consume_api_rate_limit`) | Cloudflare rate limiting ou D1 atomique selon fenêtre et précision requises | Tests de rafale et de fenêtre; aucune dépendance à une horloge client |
| Comptabilité (`accounting_write`, `accounting_state_at`) | Transaction D1 et fonctions de domaine explicites | Comparaison des soldes/états par date sur un jeu anonymisé; opérations répétées idempotentes |
| Journal d'événements assureur et protections de remboursement | Workers + contraintes/transactions D1 | Tentative de modifier un remboursement confirmé refusée ou voidée uniquement selon la règle existante |

Les noms ci-dessus sont un inventaire de fonctions métier connues et de fonctions observées dans les métadonnées. Il ne constitue pas encore la liste complète de toutes les fonctions PostgreSQL, fonctions d'extension ou dépendances indirectes.

## Contraintes PostgreSQL non transposables à l'identique

1. **Transactions et concurrence :** remplacer advisory locks, `FOR UPDATE SKIP LOCKED`, verrous de lignes et optimisme de version par transactions D1, clés d'idempotence et files à bail. Tester les collisions avec plusieurs Workers.
2. **Exclusion GiST / périodes de tarifs :** D1 ne reproduit pas la contrainte `btree_gist`; valider les plages actives dans une transaction sérialisée et ajouter des tests de concurrence.
3. **RLS et identité :** Supabase Auth et `auth.users` ne migrent pas automatiquement. Définir le fournisseur d'identité, les sessions/cookies, les rôles et l'autorisation de chaque route avant le portage. Ne jamais se fier uniquement à un rôle fourni par le navigateur.
4. **JSONB et types :** inventorier les 14 colonnes JSONB relevées; documenter les chemins réellement utilisés et ajouter une validation de schéma à l'écriture.
5. **Tâches planifiées :** remplacer explicitement les jobs `pg_cron` par Cron Triggers/Queues. Le job de rappels de paiement est actuellement signalé inactif; les jobs d'archives et de nettoyage ont des horaires actifs. Ne pas changer leur état pendant l'audit.
6. **Extensions et recherche :** `unaccent`, `pgcrypto`, `uuid-ossp` et fonctions GiST doivent être évalués par usage. Reproduire exactement la normalisation, le hachage et les comparaisons avant de retirer les extensions.
7. **Stockage privé :** R2 ne remplace pas automatiquement les politiques Supabase Storage. Implémenter autorisation serveur, URL signée à durée courte, validation du chemin, vérification de taille/type et journalisation.

## Séquence de validation avant bascule

- [ ] Exporter le schéma de production (DDL, contraintes, index, politiques, ACL, fonctions et triggers) et le versionner dans un environnement sécurisé, sans données personnelles.
- [ ] Faire correspondre chacune des 44 tables et chaque routine applicative à un écran/API ou à un job; marquer les objets inutilisés avec preuve.
- [ ] Construire un jeu de données de test anonymisé et un script de comparaison de compteurs, états, soldes, remboursements, tarifs et relations.
- [ ] Implémenter les schémas D1 dans une branche séparée, avec migrations versionnées et tests automatisés; ne pas rejouer aveuglément les 25 migrations Supabase existantes.
- [ ] Implémenter l'accès R2 privé sur un bucket de test; tester restauration, empreinte SHA-256, accès non autorisé et cycle de rétention.
- [ ] Tester les scénarios concurrents, reprises après panne, doublons, autorisations partenaires/agents, notifications et archives.
- [ ] Réaliser une répétition complète en staging, mesurer durée et écarts, puis définir plan de retour arrière.
- [ ] Obtenir validation de conformité/KVKK et décision explicite avant tout transfert de documents réels hors Supabase.
- [ ] N'effectuer aucune bascule, suppression, migration de données ou déploiement production sans autorisation explicite.

## Limites de cet état

- Les métadonnées de tables, colonnes, FK, index, fonctions et triggers ont été interrogées en lecture seule; les résultats de ce document ne remplacent pas un export DDL canonique.
- Les fonctions d'extension (par exemple les fonctions `gbt_*`) ne sont pas des règles métier à réimplémenter une par une; leurs usages concrets doivent être reliés aux contraintes/index.
- Aucun test D1/R2 de bout en bout, aucune copie de données et aucun test de bascule n'a été exécuté dans cette étape.
- Aucun changement n'a été appliqué à Supabase ou aux ressources Cloudflare de production.
