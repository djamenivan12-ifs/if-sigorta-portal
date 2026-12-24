# Plan de migration progressive Supabase vers Cloudflare D1/R2

Statut : conception uniquement — aucune ressource Cloudflare créée et aucun changement de production.

## Objectif et contraintes

- Préserver les parcours client, agent, partenaire et administrateur.
- Garder les documents privés : aucune URL publique permanente pour passeports, kimlik, justificatifs, polices ou archives.
- Viser les quotas gratuits de Cloudflare, sans présumer que le coût restera nul si les volumes dépassent les quotas.
- Ne pas couper Supabase tant que les tests de parité, la réconciliation des données et un retour arrière ne sont pas validés.
- Vérifier les obligations KVKK et les transferts transfrontaliers avant de déplacer des données personnelles ou d'assurance vers R2.

## Inventaire de référence

L'inventaire en lecture seule de production expose les tables publiques suivantes (la liste doit être réexportée juste avant toute migration) :

`accounting_capture_metadata`, `accounting_operations`, `activity_logs`, `agent_profiles`, `api_rate_limits`, `bank_settings`, `bank_settings_history`, `cancelled_archive_files`, `cancelled_archive_queue`, `cancelled_archive_tokens`, `cancelled_request_archives`, `client_notes`, `client_refunds`, `clients`, `contact_settings`, `districts`, `document_preparations`, `if_document_copy_cleanup_log`, `if_document_copy_cleanup_tokens`, `insurance_companies`, `insurance_company_deposits`, `insurance_company_withdrawals`, `insurance_cost_rate_history`, `insurance_cost_rates`, `insurance_nationality_rates`, `insurance_policies`, `insurance_price_ranges`, `insurance_prices`, `insurance_renewals`, `insurance_requests`, `insurer_request_events`, `neighborhoods`, `notification_outbox`, `partner_price_ranges`, `partner_request_drafts`, `partner_submission_operations`, `partners`, `payment_decision_operations`, `payment_reminders`, `payments`, `provinces`, `request_notes`, `uploaded_documents`, `workflow_operations`.

Cette liste de tables n'est pas un schéma D1 complet. Avant de générer les migrations D1, exporter colonnes, types, valeurs par défaut, clés primaires/étrangères, index, contraintes uniques/exclusion, politiques/grants, vues, fonctions, triggers et tâches planifiées.

## Découpage recommandé

### Phase 0 — Stabilisation et preuves
1. Conserver l'instantané de production en lecture seule et les erreurs runtime.
2. Réparer séparément la restriction de quota Supabase; ne pas confondre une migration préparée avec un service restauré.
3. Préparer un manifeste privé de stockage localement, sans jamais committer des chemins de fichiers, données clients ou secrets dans Git.
4. Ne pas supprimer de références SQL ni d'objets Storage sur la seule base d'une requête candidate.

### Phase 1 — Couche de données D1
1. Générer le schéma D1 depuis l'état réel de production, pas seulement depuis les migrations historiques du dépôt.
2. Définir les règles de conversion : UUID vers TEXT, timestamps vers représentation ISO UTC, booléens vers INTEGER 0/1, JSONB vers TEXT JSON validé.
3. Remplacer les fonctions PL/pgSQL par des services applicatifs explicites et des transactions D1. Examiner spécialement les verrous, les opérations comptables, l'idempotence, la détection des doublons et les contraintes d'exclusion.
4. Établir un test de parité pour chaque RPC métier et trigger; ne pas migrer en bloc les fonctions PostgreSQL.

### Phase 2 — Authentification et autorisations
1. Choisir et documenter le mécanisme d'authentification Cloudflare avant de modifier les cookies.
2. Préserver les rôles administrateur/agent/partenaire et les vérifications d'association partenaire côté serveur.
3. Tester l'expiration de session, la déconnexion, les accès interdits, les tentatives inter-comptes et la limitation de débit.
4. Ne pas considérer un rôle présent dans une session client comme une autorisation suffisante sans validation serveur.

### Phase 3 — Documents privés R2
1. Migrer d'abord les métadonnées et vérifier les tailles, types, empreintes et références.
2. Définir des clés R2 opaques; garder les noms de fichiers et les identifiants clients hors des URLs.
3. Servir les fichiers par routes authentifiées à durée courte, après contrôle d'accès serveur.
4. Conserver les protections d'upload, notamment taille maximale, type autorisé et vérification de signature réelle du fichier.
5. Inclure les flux de préparation/copie, justificatifs de paiement, remboursements, polices annuelles et archives d'annulation dans les tests.
6. Ne basculer les lectures qu'après réconciliation du nombre d'objets, des tailles et des SHA-256; garder le stockage source intact pendant la période de retour arrière.

### Phase 4 — Notifications et tâches planifiées
1. Migrer la boîte d'envoi et les mécanismes de réservation/lease de manière idempotente.
2. Reproduire les rappels de paiement, l'archivage hebdomadaire des dossiers annulés et le nettoyage des copies temporaires.
3. Tester les reprises après erreur, les doublons, les tâches concurrentes et les opérations abandonnées.
4. Ne pas activer deux dispatchers en parallèle sur la même file sans mécanisme de fencing démontré.

### Phase 5 — Bascule progressive
1. Restaurer un jeu de données anonymisé dans un environnement de test.
2. Exécuter tests unitaires, tests d'intégration, tests de rôles, tests de documents et tests de réconciliation.
3. Faire une répétition de migration et mesurer durée, coûts, quotas et procédure de retour arrière.
4. Utiliser une bascule contrôlée avec arrêt des écritures ou journal de changements réconciliable; éviter le double-write improvisé.
5. Garder Supabase intact jusqu'à validation explicite des parcours critiques et du plan de retour arrière.

## Critères d'acceptation obligatoires

- Connexion et redirection par rôle; les pages et API protégées refusent les utilisateurs non autorisés.
- Création de dossier, détection de doublons, paiement, remboursement, calcul des coûts et historique comptable vérifiés.
- Création, visualisation et téléchargement de police, y compris polices de deux années, vérifiés.
- Téléversements privés, justificatifs, archives annulées et suppression de copies temporaires vérifiés.
- Notifications, rappels et tâches planifiées testés avec reprise après erreur.
- Totaux et relations des tables réconciliés; inventaire R2 comparé aux références en base.
- Procédure de retour arrière testée et coût estimé inférieur au budget convenu.
- Revue KVKK et résidence/transfert des données achevée avant le déplacement de données réelles.

## Hors périmètre de ce document

Ce plan ne déploie rien, ne crée pas de ressources Cloudflare, ne modifie pas la configuration Vercel/Supabase et ne supprime aucun fichier de production.
