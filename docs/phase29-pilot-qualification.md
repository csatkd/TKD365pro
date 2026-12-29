# TKD365 Pro — Phase 29 : qualification de recette et préparation du pilote

## 1. Périmètre et décisions

Le dépôt permet maintenant de vérifier un dossier de recette privé, hors ligne, avant de le soumettre à une décision humaine. Le code ne déploie rien et ne se connecte pas à Supabase. Aucun changement d'interface, de schéma, de permissions métier, ni de flux de compétition. Les architectures cPanel et VPS restent disponibles via la [phase 28](phase28-industrialisation.md).

**Les rapports CI synthétiques ne valent pas recette de préproduction.** Les contrôles automatisés sur les doubles Auth/Storage/PSS, PostgreSQL local et le navigateur viennent en amont. Le pilote proposé est une compétition d'essai d'un seul événement, 1 à 3 clubs volontaires et 1 à 100 participants fictifs (valeurs initiales du modèle : 2 clubs, 50 personnes fictives). Ces bornes sont des garde-fous conservatoires et non des inscriptions réelles ni une capacité certifiée. Aucun participant ne doit être un enfant réel ; pas de paiement, courriel/SMS/WhatsApp réel, écriture de production ou publication publique. Un pilote impliquant de véritables athlètes, notamment mineurs, nécessitera une autorisation et une qualification distinctes.

Désigner trois responsables distincts, avec codes internes (pas de nom dans le dossier automatisé) : technique, métier/sport et protection des données. Ils examinent leurs preuves, après la campagne, et conservent le procès-verbal dans un espace privé. Ne pas confondre leur déclaration structurée avec une signature cryptographique.

## 2. Déroulement proposé de la simulation sportive

Créer un projet Supabase de recette distinct, avec même révision web/API, des comptes fictifs, une messagerie et des paiements non délivrés, scanner et équipement PSS dédiés. Avant le début, confirmer les 15 contrôles de configuration Phase 28 et faire valider les objectifs de performance et restauration. L'équipe choisit dates et personnes ; aucun événement réel n'est créé par ces scripts.

| Séquence | Acteurs et exercice | Critère observable |
|---|---|---|
| Installation | Administrateur technique : HTTPS, proxy même origine, API privée, revalidation PWA, refus des sondes privées côté public | Un jeu de paramètres propre à la recette, accès externes aux métriques refusés, absence de secrets dans le build |
| Publication | Fédération, ligue/organisateur : créer un événement fictif et catégories des disciplines disponibles | Affichage et périmètre d'organisation corrects, publication de recette uniquement |
| Inscription | Clubs A/B, coach, athlètes majeur/mineur fictifs ; refus licence/certificat invalide, validation et correction | Chaque club n'accède qu'à son périmètre, aucun objet n'est divulgué ; dossiers et réservations cohérents |
| Contrôle et tirage | Organisateur : catégories, pesées, validation, tirages et tatamis | Les prérequis et statuts existants sont appliqués ; aucune entrée invalidée n'est qualifiée par erreur |
| Compétition | Arbitres/juge affectés et non affectés : Kyorugi, Poomsae, Casse et disciplines configurées ; saisie manuelle/PSS ; essayer opération interdite et double événement | Scores et versions corrects ; réémission même ID et divergence traitées sans doublon ; jury et attribution valides |
| Interruption volontaire | Coupure réseau, rechargement, changement de compte, reprise, ancienne version PWA, conflit de score | File isolée par compte, pas d'écrasement aveugle ni perte silencieuse ; arbitrage documenté |
| Résultats | Responsable, spectateur/presse fictif : approbation, publication de recette, classement, exports, archivage | Cohérence inscriptions/tatamis/médailles, exports limités au rôle et aucune pièce privée dans les résultats |
| Exercices techniques | Panne synthétique scanner/PSS, restriction 429, arrêt SIGTERM, restauration distincte, retour arrière et réconciliation | Pas de fuite ni perte ; résultats et preuves contrôlés avant reprise |
| Clôture | Les trois responsables : revue de l'inventaire de preuves, anomalies, formation et plan support | Décision humaine documentée, aucune ouverture par défaut |

La simulation de charge locale phase 27 soumet 25/50/100 requêtes avec doubles, pas 25/50/100 personnes sur infrastructure réelle. En recette approuvée, tester distinctement les paliers de comptes fictifs simultanément actifs, selon le mix lecture/inscription/résultat prévu. Les taux de refus légitimes (tests négatifs) sont consignés à part et ne sont pas mélangés aux requêtes autorisées de la mesure de service. Stopper à la moindre fuite ou incohérence ; ne pas relancer aveuglément des écritures.

## 3. Dossier privé : 20 preuves obligatoires

| Identifiant fixe | Vérification exigée (preuve expurgée) | Relecteur |
|---|---|---|
| environment-isolation | Préflight, séparation confirmée par administrateur (origin, projet, secrets, comptes et notifications), pas de données réelles | Technique |
| hosting-and-proxy | Tests HTTPS et chemins directs, API, refus externe métriques (y compris casse/normalisation), scanner local, cache ; cPanel ou VPS retenu | Technique |
| auth-federation-admin | Matrice positive/négative des droits fédération/super admin, audit | Métier |
| auth-league-organizer | Deux périmètres d'organisateurs/ligues, refus intercompétitions | Métier |
| auth-two-clubs | Clubs A/B, lectures/modifications interclubs interdites | Protection |
| auth-coaches-officials | Coach, arbitre, juge et affectations, refus non autorisés | Métier |
| auth-athlete-adult-minor | Athlète majeur et mineur fictifs, propre dossier uniquement | Protection |
| auth-spectator-press | Consultation des résultats publics fictifs, aucun document/identifiant privé | Protection |
| registration-weigh-in-draw | Inscriptions valides/invalides, pesées, catégories et publication du tirage | Métier |
| kyorugi-scores-pss | Vrai matériel de recette, score manuel, version, doublon, panne passerelle | Métier |
| poomsae-casse-results | Discipline, juges, scores et classement ; couvrir autres disciplines configurées | Métier |
| publication-ranking-exports | Approbation, résultats, calcul et archivage/export selon rôle | Métier |
| offline-reconnection-conflicts | Coupure Internet et reprise, changement de compte, conflit, brouillon PWA | Technique |
| private-documents-scanner | Scanner réel dédié, formats, refus/révocation, quarantaine, concurrence, accès privés | Protection |
| progressive-load | Paliers 25/50/100, objectifs signés avant campagne, preuves mesures et zéro atteinte intégrité/isolation | Technique |
| sql-storage-restore | Sauvegarde/restauration SQL **et octets Storage**, RPO/RTO, RLS retestée, projet distinct | Technique |
| incident-monitoring-drain | Santé, arrêt contrôlé, confidentialité et escalade ; preuve sur hôte de recette | Technique |
| rollback-reconciliation | Retour aux artefacts compatibles et réconciliation des états sans écrasement | Technique |
| minor-data-guardrails | Rétention, accès, canaux, consentement/procédures validés par les responsables ; uniquement cas fictifs | Protection |
| pilot-scope-training-support | Clubs volontaires (codes), formation, canal support, responsables, horaires et critères d'arrêt | Métier |

Les preuves sont de courts fichiers expurgés établis par les responsables, conservés à part des pièces originales privées : chaque fichier doit indiquer le scénario, le résultat attendu/observé, la source de preuve privée, la date et la révision (pas de secret, URL signée, score nominatif, nom, dossier médical ni identifiant de mineur). Le vérificateur contrôle les octets de ces fichiers mais **ne lit pas leur sens ni ne garantit leur authenticité**. Les empreintes permettent de détecter les changements par rapport au dossier attesté, pas une falsification simultanée des preuves et du dossier. Retenir séparément et de manière immuable la révision, les empreintes et confirmations des responsables. La revue humaine est obligatoire.

## 4. Préparer et contrôler le dossier

Dans une machine autorisée, révision Git exacte candidate, conserver le rapport complet original `report.json` issu d'un checkout à ce SHA (et non d'un ancien commit ou d'un merge de PR différent), et le manifeste original de l'audit **candidate** de recette. Le paquet transmis doit être le handoff vérifié construit à cette révision selon [phase 15](phase15-release-consolidation.md). Un manifeste fixture de CI ne passe pas ce contrôle. Ne jamais reconstruire le manifeste indépendant à partir de la copie à vérifier. Le vérificateur refait la comparaison des octets du handoff ; il ne vérifie pas les fichiers installés sur un hôte distant.

Créer hors dépôt et hors racine web un répertoire privé, droits 0700 (fichiers 0600), immuable pendant vérification, avec cette arborescence exacte :

```
dossier/
  pilot.json
  quality-report.json
  release-artifacts.json
  handoff/
    api/
    web/
    release-artifacts.json
  evidence/
    environment-isolation.proof
    hosting-and-proxy.proof
    ... chacun des 20 identifiants fixes + .proof
```

Copier le [modèle JSON](templates/pilot-dossier.example.json) en `pilot.json` puis renseigner les champs sur preuves réelles de recette ; le modèle vide est volontairement NO-GO. Format date UTC strict ISO avec millisecondes, par exemple 2027-01-10T08:00:00.000Z ; dates de campagne et preuves chronologiques. La campagne ne peut excéder 30 jours et sa fin doit dater de 30 jours au plus ; revue postérieure à la campagne, non future. `environment` est un code opaque `STAGING-...` sans URL, `target` vaut `cpanel` ou `vps`. `revision` est SHA Git complet obtenu indépendamment. Reporter SHA-256 exact des fichiers `quality-report.json`, `release-artifacts.json` et des 20 preuves (par exemple `sha256sum` local). Chaque ligne contient même révision, code de recette et empreinte manifeste, date, statut et code du relecteur attendu. Seul `passed` est accepté. Les responsables attribuent les codes de rôle distincts après revue ; les codes d'exemple ne valent pas approbation. Ne pas renommer un test fixture en preuve de recette isolée.

Le bloc `load` renseigne cibles convenues **avant** mesure, trois paliers 25/50/100 (dans l'ordre), total de requêtes autorisées tentées, succès + erreurs inattendues + 429 = total ; p95 en ms sur réponse/fin, aucun événement d'intégrité ou d'isolation. Limites conservatoires du vérificateur : erreurs inattendues au plus 5 %, 429 au plus 10 % (fixer des cibles plus strictes si besoin), délai p95 maximal configurable jusqu'à 120 s selon le mix. Toute fuite/erreur d'intégrité bloque sans compensation par les moyennes. Ces limites ne sont pas une certification SLA ; le responsable peut refuser même en dessous des seuils. Le bloc `restore` contient RPO/RTO et valeurs mesurées en secondes, intégrité SQL, nombre strictement positif d'objets Storage attendus/validés par les empreintes indépendantes (Phase 27), réexécution RLS et projet distinct ; RPO/RTO ≤ 7 jours, objectifs retenus avant la mesure. Consigner détails par discipline et dépendance dans les preuves privées.

```sh
node scripts/release/check-pilot-dossier.mjs --offline-pilot-dossier \
  /chemin/prive/dossier SHA_GIT_COMPLET_ATTENDU
```

Le vérificateur refuse les entrées de dossier inattendues et les liens symboliques aux emplacements contrôlés ; taille maximale de 128 Kio pour le dossier JSON, 256 Kio pour le rapport, 2 Mio pour le manifeste ou une preuve, 10 000 fichiers/512 Mio par arbre du handoff. Conserver un espace stable, privé et non modifiable par un tiers pendant le contrôle. Aucun chemin, code de reviewer, contenu de preuve ou secret n'est imprimé par le CLI. La sortie indique uniquement identifiants fixes et verdicts :

- Code 1 : `no-go` (ou dossier illisible/refusé). Toute anomalie ou preuve manquante impose correction et nouvelle revue.
- Code 0 : `eligible-for-human-pilot-review`. Éligibilité à la revue, rien de plus : publication et pilote avec données réelles restent `blocked`. Les attestations ne sont pas signées cryptographiquement et le script ne contrôle pas les services distants.
- La CI full inclut une répétition de décision, qui doit afficher `PHASE29_FIXTURE_NO_GO_CONFIRMED` et produire `phase29-pilot-rehearsal.json`. Elle confirme que les 27 contrôles antérieurs et preuves de tests synthétiques ne lèvent aucun des 20 contrôles manuels de vraie recette.

## 5. Procès-verbal à compléter après la campagne

Remplir **hors Git**, dans l'espace privé des responsables. Ne pas inscrire de nom d'enfant ou de document médical dans ce PV.

| Rubrique | À renseigner |
|---|---|
| Date UTC / révision Git / code environnement | … |
| Option d'hébergement / empreinte du manifeste et rapport | … |
| Campagne (début, fin, périmètre et codes clubs volontaires) | … |
| Preuves techniques et sportives | Rapport du gate et références privées |
| Paliers 25/50/100, seuils et résultats | … |
| RPO/RTO convenus et effectivement mesurés | … |
| Anomalies ouvertes / fermées, criticité, responsable et action | … |
| Décision du responsable technique | NO-GO par défaut / revue favorable / réserves |
| Décision responsable métier | NO-GO par défaut / revue favorable / réserves |
| Décision responsable protection | NO-GO par défaut / revue favorable / réserves |
| Décision collégiale et date / conditions / signatures | NO-GO par défaut |
| Contacts support, arrêt, reprise, réconciliation et version de retour | … |

La décision favorable éventuelle ne concerne que le pilote fictif encadré proposé. Aucun critère ne doit être contourné ; si l'environnement change, si un incident critique survient ou une preuve devient périmée, requalifier et maintenir NO-GO. Le traitement de véritables inscriptions, mineurs et documents et l'ouverture nationale restent hors périmètre.

Suite : [Phase 30 — kit de lancement et formation pilote](phase30-pilot-launch.md).
