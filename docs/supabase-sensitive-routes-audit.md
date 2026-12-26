# Inventaire Supabase — routes métier sensibles (lecture du code)

Date de revue : 2026-12-24  
Branche source examinée : `develop`, commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`.  
Nature : revue statique ciblée de fichiers. Ce document ne prétend pas inventorier tous les appels du dépôt et ne constitue pas un test d'exécution.

## Résultats vérifiés

| Surface | Appel / ressource | Comportement à préserver lors de la migration |
|---|---|---|
| Paiement dossier | `app/api/admin/requests/[id]/status/route.ts`, `decidePayment(...)` | Authentifie l'utilisateur avec `auth.getUser()`; seuls `admin` et `agent`; confirmation/refus de paiement passent par la routine métier `decidePayment` avec IDs d'opération et de paiement, acteur et horodatage attendu. Ne pas remplacer par une simple mise à jour de statut. |
| Lecture d'un document admin | `app/api/admin/requests/[id]/documents/[documentId]/route.ts` | Vérifie rôle admin/agent, lit le dossier et son agent assigné, exige que le document appartienne au dossier, puis émet un signed URL Storage de 300 secondes. L'agent n'est refusé sur l'affectation que si un autre agent est explicitement assigné; confirmer cette règle avec le comportement métier avant de la modifier. |
| Dépôt de police | `app/api/admin/requests/[id]/policy/route.ts` | Authentification admin/agent, vérification du dossier, fichiers PDF seulement, taille maximale 10 MiB, chemins temporaires préfixés par dossier/année, vérification du document stocké, nettoyage de chemins temporaires via Storage API, préparation de copies et outbox de notifications. L'année 2 est interdite si la durée du dossier n'est pas de deux ans. |
| Remboursements | `app/api/admin/accounting/refunds/route.ts` | Rôle admin uniquement; justificatif facultatif PDF/JPEG/PNG de 4 MiB max; chemin déterministe par acteur/opération/hash pour rendre les reprises idempotentes; appel RPC `record_client_refund`. Le code ne supprime pas le justificatif si la réponse RPC est incertaine, car la transaction peut avoir été validée. |
| Téléchargement public de police | `app/api/tracking/policy/route.ts` | Rate limit par IP et identité via RPC; recherche par code du dossier filtrée sur `source = direct`; exige `policy_available`; durée de police contrôlée; URL signée de courte durée. Les dossiers partenaires ne doivent pas être exposés par cette route publique. |
| Paiement partenaire | `app/api/partner/requests/[id]/payment/route.ts` | Le handler exige `requireApiPartner()` puis délègue à `submitReceipt` avec l'identifiant du partenaire et l'acteur authentifié. L'isolement par partenaire doit rester côté serveur. |
| Webhook WhatsApp | `app/api/webhooks/whatsapp/route.ts` | Vérification du token de souscription sur GET; POST vérifie la signature HMAC avec le secret Meta, limite le corps à 1 MiB, parse le JSON et délègue à `recordWhatsAppStatuses`. Les secrets doivent rester côté serveur. |
| Limitation de débit | `lib/security/rateLimit.ts` | Hash SHA-256 de namespace + identifiant avant RPC `consume_api_rate_limit`; en cas d'erreur ou de réponse vide, bloque par défaut (30 s) au lieu de laisser passer. Le stockage de rate limit doit être atomique pour conserver cette garantie sous concurrence. |
| Outbox notifications | `lib/notifications/processOutbox.ts` | Réservation atomique par RPC `claim_notifications`, traitement des événements réservés seulement, idempotency key pour Resend, revalidation du destinataire Auth pour les emails d'affectation, puis RPC `finish_notification_result` avec jeton de lease. Un simple cron sans lease ni idempotence ne serait pas équivalent. |

## Implications pour D1 / Workers / R2

1. **Auth** : D1 ne remplace pas Supabase Auth. Il faut décider explicitement de conserver Auth ou de migrer l'identité/sessions; préserver la vérification serveur, les rôles et l'état actif des partenaires. Ne pas se fier à des rôles fournis uniquement par le navigateur.
2. **RPC et transactions** : `decidePayment`, `record_client_refund`, `consume_api_rate_limit`, `claim_notifications` et `finish_notification_result` portent des garanties métier/atomicité. Chaque remplacement doit définir les transactions D1, les clés d'idempotence, les conflits et le comportement d'échec avant tout basculement.
3. **Signed URLs** : R2 nécessite une stratégie équivalente d'accès privé et de liens temporaires. Les liens ne doivent pas être publics par défaut et doivent conserver les contrôles de dossier/partenaire.
4. **Webhooks** : garder la vérification cryptographique sur le corps brut avant le parsing JSON.
5. **Pannes** : conserver le comportement fermé en cas d'indisponibilité du rate limiter, de l'authentification ou de l'enregistrement de l'état d'une notification.
6. **Stockage** : cet inventaire n'autorise aucune suppression ou copie de fichiers de production. Toute migration doit commencer par un inventaire de références et un plan de vérification/restauration.

## Limites et prochaine vérification

- Revue ciblée, pas exhaustive : les autres routes admin, partenaire, demandes, archives, paiements, remboursements, paramètres et tâches cron doivent encore être couvertes.
- Le contenu des fonctions SQL appelées et les garanties de leurs transactions doivent être confrontés aux définitions live des fonctions avant de les réimplémenter.
- Aucun appel d'écriture en production, aucune suppression Storage, aucun déploiement ni changement de configuration n'a été effectué pendant cette revue.
