# Audit des règles métier avant migration Cloudflare — IF Sigorta

Date de revue : 2026-12-24  
Branche de travail : `migration/cloudflare-d1-audit`  
Base de comparaison du code : `develop` au commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`

## Portée et limites

Revue statique des migrations SQL et des tests versionnés. Ce document ne signifie pas que les tests ont été exécutés pendant cette revue, ni que le schéma de production a été modifié. Aucun paiement, remboursement, dossier, notification ou réglage de production n'a été écrit.

Fichiers examinés notamment :
- `supabase/migrations/202609130001_accounting_integrity.sql`
- `supabase/migrations/202609170003_payment_decisions_atomic.sql`
- `supabase/migrations/20260924124540_client_refunds.sql`
- `supabase/migrations/20260930135042_direct_request_deduplication.sql`
- `supabase/migrations/20261207130238_prevent_duplicate_insurance_requests.sql`
- `supabase/migrations/20261101154112_payment_reminders.sql`
- `supabase/migrations/20261209144423_notification_delivery_tracking.sql`
- tests SQL et applicatifs associés aux paiements, remboursements, comptabilité, doublons et notifications.

## 1. Décisions de paiement

La fonction `decide_payment` protège une décision par transaction :
- seuls les rôles `admin` et `agent` sont autorisés ; un agent doit encore être affecté au dossier ;
- le dossier doit être en `payment_review`, le paiement doit être `submitted`, et sa date de soumission doit correspondre à celle affichée ;
- confirmation/refus mettent à jour le dossier, le paiement et le journal d'activité ensemble ;
- une clé d'opération rejouée avec le même acteur et le même contenu renvoie le résultat précédent ; réutiliser cette clé pour une décision différente est refusé ;
- un échec en cours de transaction doit tout annuler.

**Portage D1 :** implémenter la décision dans une transaction D1 explicite avec contrôles conditionnels et une clé d'idempotence unique. Vérifier les lignes affectées après chaque mise à jour. Le verrouillage consultatif PostgreSQL et `FOR UPDATE` ne se traduisent pas littéralement en SQLite/D1 : il faut remplacer la stratégie par contraintes uniques, écritures conditionnelles et transactions sérialisées, puis tester les courses réelles.

## 2. Remboursements clients

La migration `client_refunds` impose :
- remboursement strictement positif, à deux décimales, daté au plus tard du jour courant à Istanbul ;
- paiement confirmé et remboursement postérieur ou égal à sa confirmation ;
- cumul des remboursements non annulés inférieur ou égal au montant collecté ;
- contrôle administrateur dans la fonction SQL ;
- historique non supprimable ; seule une annulation documentée est possible, avec auteur, date et motif ;
- les changements du paiement sont bloqués tant qu'un remboursement actif existe, si ces changements altèrent les champs protégés ;
- le reçu de remboursement reste dans un bucket privé.

**Portage D1 :** utiliser des montants entiers en kuruş (ou une représentation décimale rigoureuse), jamais des flottants JavaScript pour les calculs financiers. La vérification du cumul et l'insertion doivent être atomiques. Conserver les remboursements annulés pour l'audit, avec un historique clair et non destructif. Les reçus doivent rester privés et être servis par des URLs autorisées de courte durée, pas par un bucket public.

## 3. Comptabilité et coûts assureur

Le SQL comptable prévoit :
- clé d'idempotence pour certaines opérations de dépôts, créations de tarifs et sociétés ;
- détection des répétitions incompatibles d'une même clé ;
- contrôle de version pour éviter d'écraser une modification concurrente ;
- historique des anciennes valeurs de tarifs ;
- refus des tarifs actifs qui se chevauchent pour un même assureur, une durée et une date d'effet ;
- contrôle du disponible assureur lors des retraits ;
- séparation du prix facturé au client et du coût réel de la police ; les coûts historiques sont gelés par des gardes SQL.

**Portage D1 :** reproduire ces règles par contraintes SQLite, index uniques, transactions et écritures versionnées. Le contrôle de chevauchement PostgreSQL `btree_gist`/exclusion constraint nécessite une validation transactionnelle explicite sous D1. Préserver la distinction entre encaissement, dépôt, coût réel de police, retrait et remboursement : un dépôt n'est pas à lui seul une dépense de police. Exporter et rapprocher les soldes avant toute bascule.

## 4. Détection des dossiers en doublon

Le dépôt contient plusieurs protections complémentaires :
- déduplication récente d'une soumission directe avec une empreinte normalisée et une fenêtre de dix minutes ;
- déduplication par identité et période d'assurance : passeport normalisé et/ou numéro de kimlik normalisé, durée identique, et date de départ ou date d'expiration du kimlik selon le type de document ;
- les dossiers annulés ne bloquent pas une nouvelle demande ;
- une soumission directe réutilisée n'expose les données du dossier que si le numéro WhatsApp correspond ; sinon elle renvoie un indicateur de suivi sans révéler le code ;
- une demande partenaire déjà créée par le même partenaire peut être réutilisée ; un conflit avec une demande directe ou un autre partenaire renvoie une erreur métier ;
- les clés de soumission partenaire et les créations de documents doivent rester atomiques.

**Point de vigilance :** la migration utilise des verrous consultatifs PostgreSQL pour sérialiser les identités et les soumissions. Il faut définir un mécanisme D1 équivalent, avec contrainte/registre d'idempotence et transaction, pour éviter que deux demandes simultanées créent deux dossiers. Les index de recherche seuls ne garantissent pas l'absence de doublons. Garder les règles exactes de normalisation et les cas historiques sans empreinte.

## 5. Notifications et relances de paiement

Le système d'outbox :
- réclame les événements avec un bail (lease) et un jeton ;
- conserve l'identifiant fournisseur du message ;
- exige un identifiant fournisseur en cas de succès d'envoi ;
- distingue l'acceptation par le fournisseur de la livraison confirmée ;
- traite les callbacks de livraison en tenant compte des états déjà confirmés et des dates ;
- vérifie la signature du webhook WhatsApp ;
- réserve les relances manuelles à l'administrateur et journalise la raison.

Les relances de paiement ciblent les dossiers encore en attente après 15 minutes, évitent les doublons et excluent les dossiers annulés, déjà soumis à revue, avec justificatif ou paiement existant. La langue et le destinataire sont choisis selon la source du dossier et le partenaire actif.

**Portage D1 :** conserver l'outbox comme source de vérité ; chaque événement doit avoir un identifiant stable, un état, un nombre de tentatives, une disponibilité future, un bail et un résultat fournisseur. Ne pas confondre « envoyé/accepté » avec « livré ». Les webhooks doivent être authentifiés, idempotents et résistants aux événements reçus dans le désordre.

## 6. Compatibilité à tester avant toute bascule

- [ ] Deux confirmations simultanées sur le même paiement : une seule décision gagnante, aucun état partiel.
- [ ] Réessai après timeout : aucune double écriture ni double notification.
- [ ] Même clé d'opération avec un contenu différent : rejet.
- [ ] Deux remboursements partiels simultanés : le total ne dépasse jamais l'encaissement.
- [ ] Annulation d'un remboursement : conservation de l'entrée d'origine et motif obligatoire.
- [ ] Tarifs actifs chevauchants et modification avec version obsolète : rejet atomique.
- [ ] Retrait supérieur au solde disponible : rejet.
- [ ] Deux demandes simultanées avec même identité/période : un seul dossier créé.
- [ ] Dossier annulé : nouvelle demande possible ; dossier actif/payé : règles de réutilisation inchangées.
- [ ] Identité identique mais WhatsApp différent : aucune divulgation du code ou des données.
- [ ] Webhook sans signature valide : rejet ; callback répété ou en retard : état cohérent.
- [ ] Fournisseur accepte l'envoi mais réponse HTTP est perdue : réconciliation sans renvoi aveugle.
- [ ] Relance paiement : seuil de 15 minutes, exclusions et langue/destinataire inchangés.
- [ ] Rapprochement de tous les soldes et historiques comptables avant/après migration.

## 7. Décision de migration

Ces fonctions sont des règles financières et d'accès critiques. **Ne pas remplacer les RPC par des opérations CRUD indépendantes depuis le navigateur.** Le client doit appeler des routes serveur authentifiées ; celles-ci doivent appliquer les contrôles de rôle, puis exécuter une transaction D1 atomique. Les clés de service restent uniquement côté serveur.

La migration ne doit pas commencer par un basculement en production. Étapes requises : schéma cible et contraintes, migration de données de test anonymisées, tests de concurrence/idempotence, rapprochement comptable, répétition de bascule avec retour arrière, puis seulement une décision de déploiement. Ce document ne valide ni la conformité juridique du transfert des données ni la disponibilité de Cloudflare en production.
