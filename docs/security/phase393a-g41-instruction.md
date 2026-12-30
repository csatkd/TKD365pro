# A05.02.03-E06.03.05-G41 — Instruction contradictoire et dossier de réception

## Objet et périmètre

Réception nationale préopérationnelle du système de délivrance et de vérification documentaire. Dépôt `csatkd/TKD365pro`, branche `security/phase-23-registration-documents`, PR nº 37. Aucun accès Supabase production/préproduction, aucune fusion, migration réelle ni déploiement. Le portail reste public, gratuit, libre, sans compte ni mot de passe; les registres et fonctions d'administration restent protégés. Les interfaces, données, fonctionnalités sportives, offline-first, cPanel et VPS sont conservés.

## Résultats historiques G40, observés le 30 décembre 2026

Sur la révision exacte `aea848ac7fa4133fd7fdc901890593f507ce752a`, [GitHub Actions — run 52648932146, tentative 1](https://github.com/csatkd/TKD365pro/actions/runs/52648932146) a conclu **success** :

- Régression : **562/562 tests** réussis.
- Recette PostgreSQL métier : G31 à G39, protections et concurrence, **success**.
- Recette complète : **35/35 contrôles** (RLS, SQL, dépendances, TypeScript, build, navigateur, offline-first, topologie cPanel/VPS, etc.).
- Procès-verbal G39 : **40/40 preuves**; G40 : **43/43 preuves**, même exécution; revue contradictoire non attestée et décision NO-GO.

| Artefact historique G40 | ID | Empreinte ZIP SHA-256 observée via API GitHub |
|---|---|---|
| tkd365-quality-quick | 18197064643 | c9733b4316c646d7b7caaccd1acbbbd5930c28aab1b2dc766b70ceb4a1b1a380 |
| tkd365-business-schema | 18199035716 | fe9ad49f68acffd0c926575341fd7ffc68b3d042018e19c76798fc5d16f13ec8 |
| tkd365-quality-full | 18199392116 | 21b0ed82ad7378f1dc5e11a72457dc33cd797d0f24a719f739c25d2ec59bad5b |
| tkd365-g39-g40-reception | 18197843799 | bf4cf9ffa6887fb62b64bf91cc7d5b83eaa03dff2602f70e8de95c42976e716e |

Ces empreintes API sont des métadonnées constatées; les ZIP n'ont pas été téléchargés et recalculés lors de cette intervention. Les artefacts étaient disponibles au constat, avec rétention CI limitée. Aucun de ces résultats ne constitue une preuve physique WORM ou multisite, une signature institutionnelle ou une qualification de la nouvelle révision G41. G41 relance la recette sur son propre SHA.

## Réconciliation du conflit de PR sans fusion

Observation GitHub de G40 : `mergeable_state=dirty`, base `2dbb4daee52e62735865dc7bd19d1ce4eaacf8da`; ancêtre commun `a6d6f55004810788bdeba1d849c272d0a4cc21d6`. Analyse en lecture seule des trois arbres non tronqués : 123 chemins modifiés côté sécurité, un côté main, un seul chemin modifié différemment des deux côtés : `scripts/tests/ui-route-access.test.mjs`.

Réconciliation ciblée : préserver les assertions de main sur les rôles coach/athlète et l'arbitre autorisé, et les assertions de sécurité G39/G40 sur les routes `/verify-institutional`, `/verify-license`, `/verify-documents` et le registre institutionnel privé. Le fichier réconcilié diffère de main uniquement par les ajouts nécessaires aux routes publiques et privées de vérification. Aucun fichier métier ni branche main modifié. Aucun merge/rebase exécuté. Tests d'accès et navigation **14/14** sur le fichier réconcilié. L'état d'intégration réel est à contrôler via PR après publication et recette; une équivalence de test ne vaut pas fusion.

## Dossier automatisé G41

La CI publie `g41-collect.{json,md}` avec le PV G39/G40 et leurs manifestes dans `tkd365-g39-g40-g41-reception`. Le module `scripts/release/g41-instruction.mjs` réévalue les 43 entrées réelles du manifeste G40 et leur provenance, sans accepter un ancien SHA, une autre tentative ni un résultat de job non réussi. Le dossier inscrit six écarts contrôlés :

1. Recette technique commune.
2. Observation indépendante du run et des artefacts de GitHub.
3. Intégration PR sans conflit ni blocage.
4. Sept preuves indépendantes vérifiées (protocole G38/G40).
5. Mandats, indépendance, mesures physiques et PV à instruire par la Fédération.
6. Décision formelle d'autorisation (toujours non accordée par cet outil).

Les écarts 5 et 6 restent ouverts même si l'intégralité des contrôles techniques et des signatures d'examinateurs correspond. L'outil ne valide ni réalité d'infrastructure ni compétence juridique; aucun déploiement automatique.

## Observation indépendante après la fin de la CI

Préparer un fichier JSON privé, obtenu par des lectures authentifiées de l'API GitHub sur **le même SHA**, la PR ouverte et le run achevé. Les valeurs factuelles et l'empreinte du fichier sont vérifiées indépendamment par l'examinateur. Contrat strict :

- Racine : `schema: tkd365.g41.github-observation.v1`, `repository: csatkd/TKD365pro`, `observed_at` (UTC, moins de 24 h), `pr`, `run`, `jobs`, `artifacts`.
- PR : `number: 37`, `head_ref: security/phase-23-registration-documents`, `head_sha`, `base_ref: main`, `base_sha`, `state: open`, `merged: false`, `mergeable` booléen, `mergeable_state`. L'état clean est exigé pour clôturer l'écart d'intégration; blocked, dirty, unknown, etc. restent à instruire.
- Run : `id`, `attempt` (chaînes décimales positives), `event`, `head_sha`, `workflow_path: .github/workflows/tkd365-quality.yml`, `status: completed`, `conclusion`, `completed_at` UTC.
- Jobs : quatre objets `id,name,status,conclusion` exactement ceux de la CI, dont `G39/G40/G41 — dossier de réception provisoire`.
- Artefacts : quatre objets `id,name,digest,expired` exactement ceux de la CI (quick, business, full, reception G39/G40/G41), digests `sha256:...` et non expirés. Les identifiants et noms sont uniques. L'examinateur compare indépendamment les digests ZIP avec les téléchargements authentifiés et vérifie que le manifeste et les preuves viennent de ces ZIP; le module ne télécharge ni ne recalcule les ZIP.

Avec les preuves extraites dans `quality-results/{quick,business,full}`, et le SHA Git vérifié du candidat :

```sh
node scripts/release/g41-instruction.mjs prepare SHA G40_MANIFEST MANIFEST_PIN GITHUB_OBSERVATION OBSERVATION_PIN
```

Pour une instruction contradictoire complète, ajouter la politique d'examinateurs et les sept dossiers G40, avec les signatures et preuves réelles. Voir [G40](phase393a-g40-counter-reception.md) pour le format des pièces.

```sh
node scripts/release/g41-instruction.mjs review SHA G40_MANIFEST MANIFEST_PIN GITHUB_OBSERVATION OBSERVATION_PIN REVIEWER_POLICY POLICY_PIN PRIVATE_ASSESSMENT_DIR
```

Chaque pin provient d'un canal indépendant; un JSON généré et épinglé par le même acteur n'atteste pas son origine. Les observations et dossiers privés réels ne doivent pas être ajoutés au dépôt. La CI n'a pas besoin des clés privées ni d'autorisation d'écriture GitHub. Les preuves de décision sont conservées sous contrôle institutionnel.

## Instruction et décision

Tests ciblés locaux : **35/35** (G40, G41, pipeline et routes, dont 7 nouveaux G41). Les scénarios signés utilisent uniquement des clés et mesures fictives de test; aucune attestation externe réelle n'est disponible. Les six écarts restent explicitement évalués et les mandats/procès-verbal formel restent à traiter avec les responsables compétents, même après un résultat `eligible-for-institutional-instruction`.

**Décision NO-GO.** Aucun compte ni paiement ne peut être imposé au portail public; l'accès administratif authentifié et la confidentialité des dossiers sont préservés. Aucune mise en service n'est autorisée par la CI ou le vérificateur.
