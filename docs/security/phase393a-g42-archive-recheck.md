# A05.02.03-E06.03.05-G42 — contre-vérification des archives de réception

**Décision : NO-GO institutionnel. Aucun accès production, migration, fusion ou déploiement.**
Le portail citoyen reste public, gratuit, sans compte ni mot de passe. Les fonctions administratives et les données individuelles restent protégées. G42 ajoute uniquement un outil hors ligne, des tests et des preuves techniques, sans modifier le portail, le schéma, la synchronisation ou les possibilités cPanel/VPS.

## Résultat réel de G41

Dépôt csatkd/TKD365pro, PR 37, révision `98550a478ed25bf86bf78010404d3f10734878a7`.
CI [52653692528](https://github.com/csatkd/TKD365pro/actions/runs/52653692528), tentative 1, événement pull_request : 4/4 jobs réussis. Journal Node : 583/583 tests réussis. Rapport full : 35/35 contrôles. G39 : 40/40 preuves, G40/G41 : 43/43 preuves. L'exécution push concurrente annulée n'est pas un deuxième succès.

Observation de l'API GitHub authentifiée le 30 décembre 2026 à 09:44:53 UTC :
- PR ouverte, non fusionnée, `mergeable=false`, `mergeable_state=dirty`.
- Base main `2dbb4daee52e62735865dc7bd19d1ce4eaacf8da`.
- Lecture comparative de l'ancêtre `a6d6f55004810788bdeba1d849c272d0a4cc21d6` : un seul chemin divergent des deux côtés, `scripts/tests/ui-route-access.test.mjs`. Un calcul local à trois fichiers, avec les blobs vérifiés, renvoie 0 et aucun marqueur de conflit. Ce calcul en lecture seule n'est pas une fusion des branches ni une preuve que GitHub a résolu le conflit. L'état distant fait foi : blocage maintenu. Pas de réécriture de l'historique.

## Rejeu réel des pièces téléchargées

Les quatre fichiers ZIP ont été téléchargés depuis les artefacts de cette exécution. Leur SHA-256 calculé sur les octets compressés correspond au digest d'API pour chacun. Le rejeu des 43 JSON (y compris 3 reçus de provenance des jobs) a recomposé les empreintes du manifeste G40 et reconstruit à l'identique les rapports G39, G40, G41 archivés. Les autres membres ZIP ne sont pas extraits ni interprétés. Le résultat ne démontre pas une signature indépendante de GitHub, une mesure physique ou une autorisation fédérale.

| Artefact | ID | Octets | SHA-256 |
|---|---|---:|---|
| tkd365-quality-quick | 18200743207 | 1142 | 64a99b091ab333dde3d9b154e99c2ad19aab15438c5cde5ee8f08c43b1220492 |
| tkd365-business-schema | 18200561980 | 831409 | c7829e080e3aaa5b8fa341f99775a041d6d715049dc9598d531f0772f2eaf0b2 |
| tkd365-quality-full | 18201925315 | 2955989 | df19accee12455623c20c0c4054cee85281c86dd5ef4064fac64340cf29894f0 |
| tkd365-g39-g40-g41-reception | 18200504388 | 7898 | 06b10f5eaaa659eac4599dc02129e09514fdb7393c25ab8db592206c733aabc0 |

Manifeste G40 SHA-256 : `c625e9d2f3e9d3bcefc7d0a7de9214704a7ae53b56230832f090d3c7d93b3bfd`.
L'observation historique et le résultat machine sont dans [evidence/phase393a-g41-observation.json](evidence/phase393a-g41-observation.json) et [evidence/phase393a-g41-archive-recheck.json](evidence/phase393a-g41-archive-recheck.json).
Les ZIP ne sont pas commis, leur disponibilité GitHub est limitée par la rétention. L'examinateur mandaté doit en conserver une copie contrôlée et vérifier les digests via son propre canal authentifié.

## Reproduction hors ligne

Sur une copie de confiance de G42 contenant les règles historiques G39-G41 inchangées, Node et Python 3 (Unix/Linux, sans dépendance tierce), placer les quatre ZIP réels non renommés dans un dossier local dédié. Le rejeu enregistré a utilisé les modules G39-G41 dont les blobs ont été contrôlés sur la révision G41 exacte, dans un répertoire de travail isolé, et non un checkout complet. La CI G42 teste aussi le vérificateur sur ZIP synthétiques, sans réseau.

```bash
node scripts/release/g42-archive-recheck.mjs \
  98550a478ed25bf86bf78010404d3f10734878a7 \
  docs/security/evidence/phase393a-g41-observation.json \
  8d3ec4df7a58554e66695ce9944a7ddfe763b00d60f385df5361159ed1f883d6 \
  /chemin/artefacts-g41 --historical
```

Sans `--historical`, il faut une observation de moins de 24 h et une empreinte confirmée par un canal distinct. L'option historique ne transforme jamais l'observation en état courant. La liste des preuves et leur schéma sont spécifiques aux règles G39/G40/G41 actuellement conservées ; une évolution de ces règles exige une version correspondante du vérificateur. Le code vérifie les digests des quatre ZIP avant toute lecture des preuves, borne les tailles et le nombre d'entrées, refuse les chemins ambigus, doublons et fichiers spéciaux, extrait exclusivement les JSON nécessaires dans un répertoire temporaire privé, et refuse toute incohérence de contenu ou de reçu. Il n'appelle aucune API et ne manipule aucune clé privée. Un succès de la commande ne vaut jamais GO.

## Circuit de réception réelle — à organiser, pas à déclarer exécuté

L'institution mandate quatre examinateurs indépendants (technique, infrastructure, sécurité, protection des données) selon la politique G40 ; ils évaluent sept domaines. Pour chaque domaine : support binaire exact par critère, empreinte, preuve datée, identité/mandat du signataire, indépendance, rapport signé sur le SHA et le digest du manifeste du **candidat final**, revue contradictoire. Les signatures G40 authentifient les déclarations, elles ne prouvent pas la réalité des mesures. Ne pas signer le SHA G41 comme autorisation de G42 ou d'un candidat ultérieur.

| Domaine G40 | Pièces réelles attendues | État |
|---|---|---|
| ci_sql | Journal cluster jetable, RLS, rollback, CI indépendante | En attente d'attestation |
| build_browser | TypeScript/build, navigateur, essais anonymes de vérification publique | En attente d'attestation |
| load | Volumétrie représentative, latences et récupération après échec ; seuils définis avant essai | En attente de mesures indépendantes |
| physical_worm | Configuration et durée de verrouillage, refus d'écrasement/suppression, restauration indépendante, audit de rétention | Non qualifié physiquement |
| physical_multisite | Sites distincts identifiés, panne site/réseau, intégrité de restauration, mesures RPO/RTO, observateur indépendant | Non qualifié physiquement |
| security_review | Revue indépendante, garde et révocation des clés, exercice d'incident, contrôle des accès | En attente d'attestation |
| data_protection | Minimisation, contrôle d'accès, politique de conservation et protection des mineurs | En attente d'attestation |

Avant tout essai physique, faire autoriser un environnement **isolé** et sans données réelles, convenir par écrit des objectifs de disponibilité, RPO/RTO, rétention et de charge, planifier un exercice réversible, désigner l'observateur et les responsables. Mesurer et conserver les écarts, ne pas simuler des résultats positifs comme preuves réelles. Les responsables administratifs restent authentifiés, le portail public reste libre et gratuit. Refaire l'observation de la PR et la CI sur le candidat exact, obtenir les sept attestations et les faire instruire par la Fédération ; la décision formelle de mise en service reste un acte distinct. G43 : collecte réelle et réception contradictoire, sans déploiement.
