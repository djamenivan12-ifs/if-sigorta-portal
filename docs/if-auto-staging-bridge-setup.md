# IF AUTO — configuration du pont de préproduction

## État
Le pont lecture seule est codé sur \`feature/if-auto\`, mais il n'est pas activé. Aucun secret de pont ou de bypass Vercel n'a été créé ou configuré par cette étape. Ne pas déployer ces routes en production.

Le domaine d'alias de la branche est \`if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app\`. La protection SSO Vercel est activée pour les domaines non personnalisés. Ne pas la désactiver; le client enverra le header \`x-vercel-protection-bypass\` avec un secret distinct.

## Variables côté Vercel — environnement Preview uniquement
À configurer seulement après ajout et revue d'une commande de smoke test staging :
- \`IF_AUTO_WORKER_API_ENABLED=1\`
- \`IF_AUTO_WORKER_TARGET=staging\`
- \`IF_AUTO_STAGING_SUPABASE_URL=https://zgqbjbrsagsbliemytqo.supabase.co\`
- \`IF_AUTO_STAGING_SUPABASE_SERVICE_KEY\` : clé service-role du projet **if-sigorta-staging uniquement**
- \`IF_AUTO_WORKER_SECRET\` : secret aléatoire de 32 octets encodé en 64 caractères hexadécimaux minuscules
- \`IF_AUTO_GRANT_SIGNING_KEY\` : autre secret aléatoire de 32 octets, également 64 caractères hexadécimaux; il doit être différent et rester exclusivement côté serveur

Ne jamais configurer ces variables dans l'environnement Production. La clé service-role et \`IF_AUTO_GRANT_SIGNING_KEY\` ne doivent jamais être envoyées au Worker Cloudflare.

## Variables côté Worker Cloudflare — à configurer ultérieurement
- \`IF_AUTO_STAGING_API_URL=https://if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app\`
- \`IF_AUTO_STAGING_API_HOST=if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app\`
- \`IF_AUTO_WORKER_SECRET\` : même valeur que dans Vercel Preview
- \`IF_AUTO_VERCEL_BYPASS\` : secret de bypass d'automatisation Vercel, configuré dans les paramètres du projet et transmis uniquement en header

Ne pas mettre \`IF_AUTO_GRANT_SIGNING_KEY\` ou la clé service-role dans Cloudflare. Ne pas copier de secret dans les conversations, journaux, fichiers de test ou réponses de diagnostic.

## Séquence de mise en service
1. Ajouter une commande de smoke test qui imprime uniquement le statut, sans afficher dossier ni jeton.
2. Générer/configurer les secrets directement dans les interfaces/CLI appropriées, sans les transmettre dans ChatGPT.
3. Activer uniquement le déploiement Preview et vérifier que le Worker atteint le bon alias, passe la protection SSO et reçoit \`idle\` lorsque la file est vide.
4. Ajouter un dossier synthétique temporaire en staging, vérifier claim → grant unique → lecture, puis nettoyer le fixture et confirmer que les réglages restent fermés.
5. Garder l'émission, l'upload et la finalisation désactivés. Aucun passage en production sans revue séparée.

Le client staging rejette tout autre hôte, tout port non standard et toute réponse ambiguë; il ne retente pas un claim dont la réservation pourrait être restée active.
