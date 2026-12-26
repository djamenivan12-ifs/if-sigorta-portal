# Audit Supabase — archives, maintenance, attribution et notifications

Date : 2026-12-24  
Référence source : branche `develop`, commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`.  
Méthode : lecture statique ciblée des routes listées ci-dessous. Pas d'exécution contre la production.

## Routes examinées

### Archives de dossiers annulés
`app/api/admin/archives/[id]/route.ts`
- Accès réservé à l'administrateur.
- Lecture de `cancelled_request_archives`, puis lecture du manifeste via `readArchive`.
- Téléchargement d'une pièce depuis le bucket inscrit dans le manifeste, avec recalcul et comparaison SHA-256 avant restitution.
- Le manifeste et les fichiers doivent migrer ensemble, en conservant intégrité, confidentialité et accès admin. R2 ne doit pas servir les objets directement au public.

### Maintenance et nettoyage
`app/api/admin/maintenance/route.ts`
- Accès admin uniquement.
- RPC `claim_document_cleanup` pour réclamer des chemins éligibles.
- Suppression par API Storage du bucket `insurance-documents`, puis RPC `finish_document_cleanup`.
- Nettoyage en base des `partner_request_drafts` expirés.
- L'ordre de ces opérations et la reprise après erreur sont importants : si la suppression Storage réussit mais que la finalisation RPC échoue, le traitement doit pouvoir être réconcilié sans supprimer des documents encore référencés. Ne pas transposer ce comportement en suppression SQL des objets Storage.

### File de notifications
`app/api/admin/notifications/process/route.ts`, `app/api/admin/notifications/retry/route.ts`, `app/api/admin/requests/[id]/whatsapp/route.ts`
- Traitement et relance manuelle réservés à l'admin; le bouton WhatsApp accepte admin/agent.
- `processOutbox` utilise `claim_notifications`, puis enregistre le résultat via `finish_notification_result`.
- La relance manuelle exige une confirmation explicite que le fournisseur n'a pas livré le message et un motif.
- L'envoi dossier utilise `claim_policy_notification` avec dossier, acteur et identifiant d'opération; le traitement s'effectue seulement après réservation du bon événement.
- À reproduire : idempotence, lease/jeton, distinction échec certain vs résultat incertain, garde contre les doublons et audit de l'acteur.

### Attribution et prise en charge des dossiers
`app/api/admin/requests/[id]/assign/route.ts`, `app/api/admin/requests/[id]/claim/route.ts`
- Les handlers vérifient la session avec `auth.getUser()` et s'appuient sur `app_metadata.role`.
- Attribution administrative : modifie l'affectation du dossier et vérifie les données Auth du destinataire avant de déclencher la notification d'affectation.
- Prise en charge : admin ou agent; la logique utilise les statuts admissibles de `lib/insurance/requestWorkflow.ts`.
- La migration doit préserver l'atomicité des transitions d'affectation et de prise en charge pour empêcher deux agents de revendiquer simultanément le même dossier.

### Notes de dossier
`app/api/admin/requests/[id]/notes/route.ts`
- Session vérifiée serveur; rôle admin/agent.
- Ajout de notes liées au dossier, avec journalisation d'activité protégée par gestion d'erreur.
- Préserver auteur, dossier lié, horodatage et visibilité; une erreur de journalisation ne doit pas masquer l'état réel de l'opération principale.

### Liens de dépôt de police
`app/api/admin/requests/[id]/policy-upload-url/route.ts`
- Session vérifiée serveur; vérification du rôle et du dossier.
- Prépare le dépôt vers `insurance-documents`, avec une limite de 10 MiB et un chemin temporaire structuré par dossier et année.
- La validation serveur du chemin, du type et de la taille doit rester obligatoire; ne pas considérer les métadonnées du navigateur comme preuve du contenu.

### Accès aux polices enregistrées
`app/api/admin/requests/[id]/policies/[policyId]/route.ts`
- Accès admin/agent, vérification du dossier et de l'affectation, document associé au bon dossier.
- Émet un lien signé valable 300 secondes.
- Le remplacement R2 doit appliquer le contrôle d'accès avant émission d'un lien privé à durée limitée.

### Relances de paiement
`app/api/cron/payment-reminders/route.ts`
- Authentification du cron par secret Bearer comparé en temps constant.
- Inactif si `PAYMENT_REMINDERS_ENABLED_FROM` n'est pas configuré/valide; exige aussi les variables d'accès WhatsApp.
- RPC `claim_payment_reminders`, puis relecture de l'éligibilité via `payment_reminder_recipient` avant appel externe; traitement et comptabilisation des résultats.
- Le portage doit conserver le secret de cron, le coupe-circuit, la revalidation immédiate avant envoi et les garanties de réservation/anti-doublon.

## Conséquences pour la migration

1. **Les procédures RPC sont des contrats métier**, pas de simples raccourcis SQL. Il faut examiner leur définition live et les cas de concurrence avant toute réécriture en D1.
2. **Les suppressions Storage sont une opération en plusieurs étapes**. Prévoir états de reprise, journal de suppression et réconciliation si l'effacement de l'objet et la mise à jour DB ne se terminent pas ensemble.
3. **Les archives annulées sont des données de conservation**, avec manifeste et empreintes; ne pas les confondre avec les documents temporaires éligibles au nettoyage.
4. **Les tâches cron et notifications doivent être idempotentes** et résistantes aux exécutions concurrentes, aux délais et aux réponses fournisseur incertaines.
5. **L'authentification Supabase reste une dépendance distincte de D1** tant qu'une décision explicite sur le fournisseur d'identité n'a pas été prise.
6. Cette revue ne vaut ni test runtime ni preuve de fonctionnement sous quota restreint. Aucun changement de production n'a été effectué.

## Limites

Cet audit couvre uniquement les fichiers nommés ci-dessus. Les routes admin restantes, les routines SQL `claim_*` / `finish_*`, les politiques Storage, et la correspondance complète des tables restent à vérifier avant implémentation.
