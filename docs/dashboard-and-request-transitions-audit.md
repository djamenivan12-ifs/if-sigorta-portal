# Audit du tableau de bord, des calculs comptables et des transitions de dossier

Date : 2026-12-24  
Code source examiné : branche `develop`  
Destination : branche `migration/cloudflare-d1-audit`

## Portée

Revue statique de `lib/dashboard/load.ts`, `lib/dashboard/model.ts`, `lib/accounting/load.ts`, `lib/accounting/model.ts`, `lib/accounting/readRows.ts`, `lib/supabase/collectRows.ts` et `app/api/admin/requests/[id]/status/route.ts`. Les résultats décrivent le code lu, pas une exécution réelle en production.

## Tableau de bord et rapports

- Les lectures paginent les résultats via `collectRows` par plages de 250 lignes; une erreur renvoie une erreur plutôt que de présenter silencieusement un résultat partiel.
- Les agents voient leurs dossiers attribués dans la requête principale. La file d'attente non attribuée est chargée séparément et filtrée par les statuts `CLAIMABLE_STATUSES`. Les renouvellements peuvent inclure les dossiers non attribués afin que les agents puissent les voir, puis sont filtrés en mémoire.
- Les paiements du tableau de bord ne retiennent que le statut `confirmed` et la période `verified_at`; le périmètre agent passe par la relation du dossier et son agent assigné.
- Les rapports et le tableau de bord réintègrent des données des archives financières. Les paiements archivés sont dédupliqués par identifiant contre les données live; le chargement comptable fusionne dossiers, paiements, remboursements et polices archivés selon leur ID.
- Les archives financières sont lues dans le bucket dédié, vérifiées par SHA-256, puis validées sur la version du manifeste et l'identifiant du dossier. Les erreurs autres que l'absence reconnue d'une table d'archives échouent de manière fermée.
- Le modèle monétaire convertit les montants en centimes entiers. Si un montant est invalide ou dépasse la précision entière sûre, les totaux peuvent devenir indisponibles plutôt que produire un montant réputé fiable.
- Les périodes mensuelles utilisent le fuseau turc UTC+03:00. Cette convention doit être conservée et testée dans le portage.

## Transitions de dossier examinées

La route `app/api/admin/requests/[id]/status/route.ts` :
- authentifie l'utilisateur par `auth.getUser()`, puis accepte uniquement les rôles admin et agent;
- permet à un agent de modifier uniquement un dossier qui lui est attribué;
- délègue les décisions de confirmation/refus de paiement à `decidePayment`, avec ID du paiement, horodatage de soumission et UUID d'opération;
- ne commence la préparation de police qu'après `payment_confirmed`, vérifie l'assureur actif, l'âge, la durée et un tarif actif effectif à la date turque courante;
- fixe le coût réel côté serveur et effectue une mise à jour conditionnée à l'ancien statut, afin de retourner un conflit si le dossier a changé;
- empêche l'annulation d'un dossier déjà `policy_available` ou `cancelled`, et utilise aussi une mise à jour conditionnelle sur l'ancien statut;
- écrit l'activité après l'opération principale; une défaillance de journalisation est enregistrée mais ne fait pas échouer une transition métier déjà terminée.

Ces opérations ne constituent pas toutes une transaction unique entre la mise à jour du dossier et le journal d'activité. Le portage doit décider quelles traces sont obligatoires et garantir une réconciliation si une étape secondaire échoue.

## Conséquences pour D1 et Workers

1. **Pagination :** D1 n'a pas l'API PostgREST ni ses limites de lignes. Définir une pagination stable et des tests sur plus de 250 résultats; conserver un ordre déterministe.
2. **Données archivées :** reproduire la fusion live/archives sans doublons, les contrôles d'intégrité, la gestion d'erreur fail-closed et les filtres de périmètre agent.
3. **Argent :** préférer les entiers en centimes dans D1 pour éviter les écarts de précision; définir la conversion des montants PostgreSQL actuels et tester les cas invalides.
4. **Autorisations :** les vérifications admin/agent et l'affectation des dossiers doivent être exécutées côté serveur, pas confiées au client. Les règles d'accès aux données d'archives doivent être conservées.
5. **Concurrence :** les mises à jour conditionnées au statut doivent devenir des opérations conditionnelles atomiques D1 et retourner un conflit si aucune ligne n'a été modifiée.
6. **Tarification :** conserver l'ordre de priorité des tarifs actifs, date d'effet, durée, âge et fuseau `Europe/Istanbul`. Vérifier la parité avec les contraintes et fonctions SQL existantes.
7. **Activité :** définir si l'écriture du journal fait partie de la transaction métier ou d'un outbox durable. Ne pas ignorer les erreurs sans mécanisme de réconciliation si la traçabilité devient une exigence légale ou opérationnelle.
8. **PDF :** le rapport mensuel s'appuie sur `pdf-lib` dans un runtime Node.js. Tester le rendu et les polices si le rapport est porté vers Workers.

## Tests de parité à préparer

- Agent avec dossier attribué, dossier d'un autre agent et dossier non attribué.
- Confirmation/refus de paiement avec doublon d'opération et horodatage périmé.
- Deux requêtes concurrentes qui tentent de commencer la préparation ou d'annuler le même dossier.
- Tarifs absents, inactifs, à date future, âge hors plage, durée non valide et chevauchement.
- Rapport mensuel aux bornes de mois en heure turque, avec paiements live et archivés.
- Archives invalides, hash incorrect, archive indisponible et doublons entre données live et archives.
- Totaux en centimes, montants nuls/invalides et résultat trop grand pour un entier sûr.

## Limites restantes

Cette revue n'inspecte pas toutes les fonctions SQL appelées indirectement et ne lance pas de tests. La parité des fonctions `decide_payment`, `accounting_write`, des triggers et du système d'archives reste à établir avant toute migration de données ou bascule de trafic. Aucune donnée ni configuration de production n'a été modifiée.
