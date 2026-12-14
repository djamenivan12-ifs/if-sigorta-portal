# IF AUTO — état de livraison, 12 décembre 2026

**Décision : NO GO pour l'émission réelle. GO pour répétitions synthétiques isolées; un test réel de connexion seule a été validé et refermé.**
Le site IF Sigorta en production, sa base, ses opérations et ses paramètres restent inchangés. Aucun passage à un abonnement payant.

## Éléments vérifiés
| Contrôle | Preuve |
|---|---|
| Cycle Cloudflare avec navigateur réel et données fictives | Supabase: passed, 2026-12-12 01:00:05.413342–01:00:08.701987 UTC, revision 0, enabled=false, worker_ready=false |
| Exécution Cron | Horodatage compatible avec le Cron; confirmation indépendante des journaux Cloudflare encore nécessaire |
| Stockage privé hébergé + transaction annulée + nettoyage | GitHub Actions 48910290952 |
| Six protections comptables, remboursements, destinataires, archivage réunies | GitHub Actions 48910597551, base jetable |
| Récupération et contrat du runner hébergé | 48911287076, 48911287110 |
| Rapport synthétique et budget | 48911531306 |
| Candidat Worker et classification de session | 9bdeecd, CI en cours lors de la rédaction |
| Rapport JSONL hors ligne | présent, tests en cours lors de la rédaction |

Le rapport local est disponible avec `npm.cmd run report:synthetic -- 2026-12-12 <fichier-jsonl-local>` dans workers/skyline. Il nécessite des reçus structurés exportés, n'interroge pas Cloudflare et ne programme aucun envoi. La couverture de l'export et le quota du compte ne sont jamais déduits des logs.

## Conditions non satisfaites — bloquantes
- Accès autorisé à Skyline, sélection réelle des produits et plafond approuvé; vérification du mode d'émission et des confirmations réellement affichées.
- Débit indépendant et identifiable, données de contrats réels et vérification des champs par produit/durée, y compris nationalité d'origine.
- Programme d'émission réelle: pas de clic d'achat opérationnel dans le code actuel; connexion unique Cloudflare validée; cycle récurrent et récupération de session non validés.
- API distante opérationnelle à portée minimale, identité technique stable, contrôle des droits, expiration/rotation des accès; aucun service-role côté Worker.
- Projet de test incomplet par rapport à la production: candidats SQL non tous installés en préproduction, compatibilité des triggers, historique et archivage intégral à revoir. Aucune migration production maintenant.
- Connexion aux mesures réelles Cloudflare, source de logs durable et planification des rapports; candidat Worker en mode bloqué par défaut en l'absence du lecteur de quota. Pas de rapport envoyé automatiquement.
- Vérifier le contrat d'intégration avec les notifications du site IF Sigorta (seul expéditeur); validation du traitement des données personnelles, règles de conservation et approbation finale.

## Ordre de mise en service (à exécuter uniquement après les preuves)
1. Geler et examiner le commit retenu, tests récents verts, faire une répétition indépendante et sauvegarder les artefacts; aucune fusion automatique.
2. Construire la préproduction fidèle au schéma sans importer de données clients, vérifier les privilèges, conflits et compatibilité. Ne jamais recopier les clés de production.
3. Tester l'exécuteur hébergé avec identité restreinte et les deux verrous fermés. Vérifier les limites de ressources sur le compte, sans souscrire un plan payant. Garder les endpoints de développement fermés en production.
4. Pilote supervisé selon if-auto-pilot-runbook.md : un dossier réellement nécessaire et payé, devis contrôlé, émission manuelle séparée et preuve indépendante, téléchargement puis validation du PDF. Pas de deuxième achat après incertitude.
5. Une fois les opérations réelles implémentées, valider le mode test/observation, les interruptions et l'intégration finale; revue et autorisation explicite avant tout déploiement en production. Ne pas activer les verrous sur la foi des simulations.

## Arrêt et retour arrière
- Arrêter les nouveaux déclenchements de l'agent (désactiver son planning et sa capacité d'acceptation; ne pas désactiver le site ou les agents humains). Ne pas interrompre aveuglément une opération financière déjà lancée.
- Conserver les réservations et preuves de débit dont l'issue est incertaine. Réconcilier en lecture seule; ne pas réessayer un achat et ne pas supprimer de preuves pour débloquer une file.
- Avant un achat, libération uniquement via un contrôle serveur attestant l'absence d'intention durable et de débit; jamais par expiration automatique seule.
- Après achat vérifié: récupérer les documents existants; si une finalisation a une réponse perdue, lire le résultat puis rejouer exactement la même finalisation autorisée, pas la souscription.
- Révocation des identifiants techniques et restauration d'une version vérifiée du Worker selon un plan approuvé. Ne pas restaurer aveuglément une ancienne base ni effacer les transactions intervenues depuis. Pas de rollback SQL destructif.
- Pour le Worker fictif actuel, retirer seulement le Cron de test après validation; garder les liaisons, secrets et verrous. L'assistant n'a pas accès aux commandes Cloudflare et ne peut confirmer cette suppression.

La présente procédure ne déclenche aucune opération, ne remplace pas les validations externes et n'accorde aucune autorisation d'achat.

## Mise à jour — 13 décembre 2026
- Connexion automatique locale Skyline validée par le propriétaire sur fb2324b: 13 réponses API réussies, zéro erreur API, tableau de bord reconnu dans le même onglet, aucun achat ni demande de crédit. La reconnexion hébergée n'est pas encore validée.
- Préproduction: 29/29 contrôles structurels sélectionnés; régression intégrée de conservation des preuves d'achat réussie (49037908919). Archivage destructif toujours désactivé; 29/29 ne signifie pas parité intégrale.
- Le site IF Sigorta reste seul responsable des notifications clients et partenaires. Aucun envoi ni changement de leur système par IF AUTO.
- Décision inchangée: NO GO émission réelle. Les tests locaux réussis ne constituent ni une autorisation d'automatisation hébergée ni une preuve de débit indépendant. Pas de fusion, activation ou déploiement production.

## Preuve supplémentaire — connexion hébergée, 13 décembre 2026
Le propriétaire rapporte une connexion réelle unique via le Worker privé Cloudflare : dashboard_verified_same_tab, authenticated=true, browserClosed=true, 13 réponses API réussies, 0 erreur API, 1 requête bloquée. Aucun achat, crédit demandé ou upload. Redéploiement fermé confirmé (off/0/0), version d4bf3caa-75c4-476f-9637-283e26cccfe3, aucune cible publique. Verrou consommé, pas de remise à zéro. Nettoyage des secrets dédiés à vérifier. Le quota restant n'a pas été confirmé indépendamment. Cette preuve valide la connexion seule, non l'émission ou le fonctionnement récurrent. Décision NO GO émission réelle inchangée. IF Sigorta seul assure les notifications.

## Consolidation du 13 décembre 2026 — limite de la validation sans nouveau pilote
- Les trois secrets de la connexion réelle unique ont été supprimés, liste vide rapportée. Aucun nouveau test de connexion réelle.
- Préparation Cloudflare fictive d'un an : succès complet dans le même onglet, devis fictif, navigateur fermé. Test fictif hébergé de deux ans : blocage avant connexion, cause historique non prouvée. Diagnostic fermé ultérieur : les deux permis consommés, limitation actuelle de fréquence, liste de secrets vide. Les deux permis restent intacts. Scénario deux ans validé localement en Chromium uniquement.
- Planificateur séquentiel : tests unitaires (49058783982) réussis, raccordement privé Durable Object et compilation sans déploiement (49058965375) réussis. Régression de persistance locale supplémentaire : premier essai 49059059027 échoué (API Miniflare incompatible); corrigé par Wrangler local dans ec3eb93, résultat CI à vérifier. Pas de mesure fiable du quota journalier de compte ni de planning opérationnel. L'API de disponibilité Browser Run et les estimations Analytics ne constituent pas le quota de facturation.
- Contrôle en lecture seule de la préproduction : un réglage fermé, zéro réglage ouvert, zéro client/dossier/job/intention/outbox/utilisateur Auth, zéro table ordinaire publique sans RLS, assureur synthétique présent. Aucun changement de la production.
- Conditions encore nécessaires : dossier légitime payé et autorisé, preuve d'un résultat de recherche fiable pour nouveau client, validation des champs et tarifs du fournisseur, référence de débit indépendante (si absente demander une méthode officielle à Skyline), PDF réels pour les produits autorisés, identité technique et API distante restreinte, moteur réel d'émission et de finalisation, validation de parité et traitement des données, approbation finale. Ne pas acheter pour générer artificiellement des preuves; ne pas répéter un achat existant. L'exécuteur n'est pas opérationnel en production.
- Prochain point d'intervention du propriétaire : obtenir les éléments fournisseur et préparer un nouveau dossier payé par son flux manuel habituel; exécuter uniquement pilot:check puis, après vérification des conditions du runbook, pilot:preview. Garder les informations personnelles et secrets en local. Le pilote s'arrête avant souscription. IF Sigorta reste seul expéditeur de notifications. Aucune activation ni fusion.

Validation corrective : CI 49059196161, jobs unit et private-build réussis sur ec3eb93. Le journal du job 150906514150 confirme la concurrence et la persistance SQLite après redémarrage local de Wrangler, compilation privée dry-run réussie, audit npm sans vulnérabilité détectée. Ce résultat remplace l'échec Miniflare et ne vaut pas déploiement du coordinateur hébergé. NO GO réel maintenu.

## Mise à jour du 14 décembre 2026 — pilote réel supervisé
- Publication séparée de l'interface administrateur OFF en lecture seule sur develop (4749d616, Vercel READY dpl_7yLhYRstrnuZR2WJYYU9qXis4UZw, domaine production associé). Aucun moteur, API opérationnelle, migration ou déclenchement automatique publié. Les affirmations antérieures « pas de déploiement » concernent le moteur, non cette interface.
- Dossier légitime payé, nouveau client, un an : préparation supervisée et devis réels, 12 contrôles de dossier réussis; choix candidat et vérification du crédit réussis, arrêt avant achat confirmé. La recherche d'un nouveau client a encore nécessité une confirmation humaine; l'éligibilité et les entrées financières ne sont pas validées automatiquement.
- L'opérateur rapporte émission manuelle réussie. Rapports réels : une ligne police, une ligne débit, identité et période concordantes, variation de solde égale au prix. Référence de débit indépendante absente, couverture complète du rapport non prouvée.
- Téléchargement du PDF existant réussi; le contrôle de présence retrouve cinq valeurs attendues. Passeport masqué confirmé par opérateur. Correction 1665b667 : diagnostic local du PDF existant confirme un masque au champ PASAPORT NO sur la première page avec préfixe compatible, aucune incompatibilité détectée; deuxième occurrence non résolue. Identité complète et présence sur une même page non vérifiées. Tests locaux 5/5 et cinq suites isolées GitHub sur 1665b667 réussis; Code checks du dernier commit documentaire encore en cours au moment de la lecture. Ne pas convertir une compatibilité de préfixe en identité vérifiée. Aucun nouveau téléchargement ou achat nécessaire pour ce diagnostic.
- Décision : GO pour les étapes supervisées éprouvées, NO GO émission, finalisation et upload autonomes. Pour le client actuel, achever le traitement manuel autorisé après contrôle visuel du PDF et correspondance avec la police active et l'identité complète du dossier dans Skyline. Ne pas créer un second contrat. Pour l'automatisation, obtenir une source fournisseur fiable de liaison police-débit et police-identité, ainsi que les autres prérequis d'intégration ci-dessus; à défaut, conserver une validation humaine explicite, sans déclarer les preuves absentes comme vérifiées. Ne pas importer de PDF ou données réels en staging. Aucune donnée personnelle, numéro ou montant de compte consigné ici. IF Sigorta reste seul expéditeur des notifications. Aucun changement production pendant ce pilote.

## Mise à jour du 14 décembre 2026 — pilote réel supervisé de deux ans
- Le pilote supervisé du nouveau dossier de deux ans a préparé le formulaire Skyline, présenté GULF ECO à 690 ₺, et observé 1 046,72 ₺ de crédit. Le solde attendu après émission manuelle était 356,72 ₺. L'opérateur a indiqué que l'émission était terminée; les deux PDF annuels ont été récupérés par le parcours de lecture seule.
- Les contrôles textuels retrouvent pour chaque PDF le numéro de police, le nom assuré, les dates et la nationalité. Le passeport reste masqué; le préfixe est compatible mais ne prouve pas l'identité complète. Les deux contrats doivent rester sous contrôle visuel humain. La référence indépendante du débit et la correspondance complète de l'identité ne sont toujours pas vérifiées automatiquement.
- Aucun PDF réel n'a été envoyé au staging et aucune finalisation IF Sigorta automatique n'a été effectuée par ce pilote. Ne pas conclure que le téléversement a été réalisé à partir du seul téléchargement local.
- Liaison en cours sur `feature/if-auto`: stockage durable du grant à usage unique, RPC qui revérifient le réglage/réservation/paiement/remboursement, routes de lecture limitées au staging et client Worker sans retry. Les migrations 20261214110327/110727/110855/111633 ont été appliquées uniquement à `if-sigorta-staging`; le claim d'un job, le grant à usage unique et la lecture du dossier sont encore staging-only. Test transactionnel synthétique annulé; après rollback, réglages fermés et tables de travail vides.
- Cette nouvelle couche est un accès en lecture au dossier, pas un moteur d'émission, d'upload ou de finalisation. Le client n'est pas encore raccordé au runtime Cloudflare; aucune variable d'environnement n'a été ajoutée, aucun déploiement de ces routes, aucune modification de production. Décision inchangée : NO GO émission/upload/finalisation autonomes tant que la preuve fournisseur indépendante, la revue d'identité et les autres conditions du runbook ne sont pas satisfaites.

## Vérification du 14 décembre 2026 — liste de nationalité Skyline
- L'inspecteur en lecture seule reconnaît maintenant le champ `Uyruğu` (entrée personnalisée) et rattache ses boutons d'options malgré le débordement horizontal de la liste.
- La page a exposé 13 lignes visibles, dont le choix vide. Les valeurs internes sont absentes et la liste complète n'a pas été observée; `providerMappingVerified=false`. Ne pas traiter ce résultat comme une validation du mappage assureur.
- Aucun champ n'a été rempli, aucune nationalité choisie et aucun formulaire envoyé.
- Vérification locale : 163 tests du worker et les quatre scénarios Chromium synthétiques réussis avec Chrome installé, en remplacement de l'exécutable Chromium Playwright absent de l'environnement.
- Cela clôt le diagnostic de détection seulement. L'émission, l'upload, la finalisation et le déploiement restent interdits par la décision NO GO ci-dessus.

## Mise à jour du 14 décembre 2026 — intake IF Sigorta vers IF AUTO en staging
- Le statut `payment_confirmed` alimente la file IF AUTO seulement si les deux verrous `enabled` et `worker_ready` sont ouverts, pour un dossier direct ou partenaire non affecté. Le claim sélectionne le plus ancien dossier admissible, puis les RPC du grant revérifient réservation, révision, paiement confirmé au montant attendu, remboursement et intention d'achat.
- Le mode opérateur `prepare:staging-dossier` est raccordé au claim → grant à usage unique → lecture d’un dossier, puis à la préparation Skyline supervisée. L’hôte Vercel est fixé au preview protégé. La nationalité doit correspondre à une option unique réellement visible et l’opérateur la confirme par dossier. En cas d’incertitude, pas de retry; la réservation reste retenue pour revue manuelle. Pas d’achat, d’upload ni de finalisation automatiques. `quote:staging-dossier` est une étape distincte et supervisée. Le précontrôle `status:staging-bridge` / `/api/if-auto/worker/status` lit les verrous et le nombre de jobs en attente sans réclamer de dossier ni exposer ses identifiants.
- Vérification locale: 23 tests ciblés, 20 tests `test:bridge`, 175 tests `test:browser`, quatre scénarios Chromium synthétiques et le smoke `test:next-bridge` réussis. Chrome installé a remplacé le binaire Chromium Playwright manquant. Aucun site fournisseur, dossier réel ou donnée client n’a été utilisé.
- État opérationnel: le preview Vercel de `feature/if-auto` est prêt sur le HEAD `1350415`; les routes claim/grant/lecture sont présentes mais leurs six variables serveur requises sont absentes du périmètre preview. Le nouvel endpoint de précontrôle et le Worker local restent dans les modifications locales non publiées. `stagingWorkerConfig()` reste donc indisponible avant tout accès à la base. Le smoke bridge indique `enabled=false`, `workerReady=false`, `canClaim=false`, `realIfSigortaConnected=false`; aucun dossier n’a été réclamé. La relation n’est pas activée.
- Prérequis d’un essai réel supervisé: publier après revue les modifications locales sur le preview protégé; configurer côté Vercel Preview `IF_AUTO_WORKER_API_ENABLED`, `IF_AUTO_WORKER_TARGET`, `IF_AUTO_STAGING_SUPABASE_URL`, `IF_AUTO_STAGING_SUPABASE_SERVICE_KEY`, `IF_AUTO_WORKER_SECRET` et `IF_AUTO_GRANT_SIGNING_KEY`; configurer côté Worker local `IF_AUTO_STAGING_WORKER_SECRET` et `IF_AUTO_STAGING_VERCEL_BYPASS`. Lancer d’abord `status:staging-bridge` pour vérifier la connexion sans claim. Puis vérifier que la file ne contient que le dossier visé: le claim prend le plus ancien candidat, pas un identifiant choisi manuellement. Définir la reprise manuelle des réservations bloquées avant d’ouvrir les verrous. Pas d’activation ni de déploiement production dans cette étape.
