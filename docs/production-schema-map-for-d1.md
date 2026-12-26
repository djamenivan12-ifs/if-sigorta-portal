# Cartographie du schéma de production pour préparer D1

Date : 2026-12-24  
Méthode : requêtes de métadonnées en lecture seule sur le schéma `public` du projet Supabase. Aucun contenu client n'a été extrait par cette étape et aucune écriture n'a été effectuée.

## Résumé observé

- 44 tables de base dans `public`.
- 44 clés primaires.
- 41 contraintes de clé étrangère.
- 18 contraintes `UNIQUE`.
- 14 colonnes `jsonb`.
- Aucune colonne de type enum ou type utilisateur recensée par `information_schema`.
- Le schéma réel est plus récent/plus large que certaines migrations initiales du dépôt : il faut donc utiliser les métadonnées de production comme référence de comparaison, mais pas les exporter directement vers la production cible sans rapprochement des migrations et du code.

## Domaines de données

### Dossiers et clients
- `clients` : identité, coordonnées WhatsApp et adresse.
- `insurance_requests` : dossier, statut, source directe/partenaire, dates, prix client, coûts assureur et identifiants d'assignation.
- `activity_logs`, `request_notes`, `client_notes` : historique et notes.
- `insurance_renewals` : renouvellements et liens vers le dossier d'origine/nouveau dossier.

### Documents et archives
- `uploaded_documents`, `insurance_policies`, `document_preparations`.
- `cancelled_request_archives`, `cancelled_archive_files`, `cancelled_archive_queue`, `cancelled_archive_tokens`.
- `if_document_copy_cleanup_log`, `if_document_copy_cleanup_tokens`.

Ces tables doivent être traitées avec les chemins de stockage comme références, pas comme contenu de fichiers. Le transfert des fichiers vers R2 doit être une opération distincte, vérifiée par taille et SHA-256, et garder les buckets privés.

### Paiements et comptabilité
- `payments`, `client_refunds`.
- `insurance_companies`, `insurance_company_deposits`, `insurance_company_withdrawals`.
- `insurance_cost_rates`, `insurance_cost_rate_history`, `insurance_nationality_rates`.
- `accounting_operations`, `accounting_capture_metadata`, `bank_settings`, `bank_settings_history`.

Ne pas importer les montants financiers en flottants. Utiliser un stockage décimal exact ou des unités entières en kuruş, et réconcilier les totaux par période et par assureur.

### Accès, partenaires et opérations
- `partners`, `agent_profiles`, `partner_price_ranges`, `partner_request_drafts`, `partner_submission_operations`.
- `payment_decision_operations`, `workflow_operations`, `api_rate_limits`.
- `notification_outbox`, `payment_reminders`, `insurer_request_events`.
- `contact_settings`.
- Référentiels : `provinces`, `districts`, `neighborhoods`.

## Dépendances et suppressions

Les règles de suppression des clés étrangères ne sont pas uniformes :
- plusieurs données de dossier sont en `ON DELETE CASCADE` ;
- les remboursements référencent le paiement et le dossier en `RESTRICT` ;
- les archives ont des liens en `RESTRICT` ;
- certaines références vers l'assureur sont en `SET NULL` ou `NO ACTION`.

**Conséquence :** ne pas importer ou supprimer table par table au hasard. La séquence doit suivre les dépendances ; les journaux, opérations d'idempotence et archives doivent être conservés selon leurs règles métier. La stratégie d'archivage des dossiers annulés doit être reproduite explicitement, pas remplacée par un effacement générique.

## Ordre d'import proposé pour un environnement de test

1. Référentiels : provinces, districts, neighborhoods.
2. Identités de référence : clients, partenaires et profils d'agents (les comptes d'authentification sont un flux séparé).
3. Assureurs et grilles tarifaires, avec historique.
4. Dossiers et renouvellements.
5. Paiements et remboursements.
6. Documents en tant que métadonnées, puis polices et préparations temporaires.
7. Journaux, notes et événements.
8. Opérations d'idempotence, brouillons, relances et outbox.
9. Tables d'archives, index d'archives et métadonnées de nettoyage.
10. Paramètres opérationnels et comptables.

Cet ordre est indicatif : l'importeur devra utiliser un graphe de dépendances dérivé des clés étrangères et gérer les cycles éventuels. Ne pas importer les secrets de session ou jetons temporaires comme des identifiants valides.

## Vérifications obligatoires sur une copie de test

- [ ] Comparer les noms et types de colonnes avec les migrations du dépôt ; expliquer chaque écart.
- [ ] Générer un inventaire complet des contraintes, index, vues, fonctions, triggers, RLS, grants et tâches planifiées.
- [ ] Vérifier les orphelins avant import et les contraintes après import.
- [ ] Comparer les nombres de lignes par table sans exporter les données personnelles dans les journaux.
- [ ] Comparer les sommes financières et les soldes par assureur/période.
- [ ] Vérifier les liens entre chaque document et sa référence de stockage.
- [ ] Tester les workflows de paiement, remboursement, doublon, notification et archive sur données synthétiques.
- [ ] Tester l'authentification et les autorisations séparément : le schéma applicatif ne remplace pas Supabase Auth automatiquement.
- [ ] Faire un test de répétition (import rejoué) et un test de reprise après échec.
- [ ] Garder un plan de retour arrière avant tout basculement.

## Limites actuelles

Cette cartographie n'est pas un export complet du schéma et ne contient pas le DDL exhaustif. Le nombre de tables/contraintes seul ne suffit pas pour générer un D1 fidèle. Les fonctions PL/pgSQL, triggers, politiques RLS, rôles Auth, tâches `pg_cron`, extensions PostgreSQL et contraintes d'exclusion nécessitent des équivalents applicatifs/D1 et des tests dédiés.

Le prochain livrable technique devrait être un inventaire des index et contraintes uniques ainsi qu'une vérification des écarts entre schéma réel et migrations versionnées. Aucun déploiement Cloudflare et aucune modification de production ne sont autorisés par ce document.
