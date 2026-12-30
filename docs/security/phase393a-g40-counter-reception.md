# A05.02.03-E06.03.05-G40 — Recette nationale préopérationnelle et PV contradictoire

## Cadre

Branche `security/phase-23-registration-documents`, PR nº 37. Révision G39 de référence : `392b493309e55a752ff1b55401a6cd9f8d3a7267`. Le portail public demeure gratuit, libre, sans compte et sans mot de passe. Les fonctions administratives restent protégées. Aucun accès Supabase production ou préproduction, aucune migration réelle, fusion de branches, publication ou modification du workflow de migration. Les interfaces et fonctions sportives, les archives, offline-first et les modèles cPanel/VPS sont inchangés.

## Écarts effectivement constatés et traitement

| Écart | Constat | Traitement / état |
|---|---|---|
| G40-Q01 — recette locale partielle | G39 : 484/509 réussis, 25 échecs | Arbre et objet commit Git reconstitués et vérifiés à leurs SHA GitHub; 347/347 SQL historiques/correctifs et 866/866 sources actives de la campagne vérifiés par empreinte. G39 quick relancé : 555/555 réussis, zéro échec. La copie n'est pas un checkout complet de tous les actifs. |
| G40-Q02 — déclenchement CI | G39 : aucun check sur le SHA; PR 37 en conflit avec main (`dirty`) | Déclenchement push limité à la branche sécurité dans le seul workflow qualité; même SHA pour les jobs. Les jobs SQL et full sont indépendants du succès quick pour produire les diagnostics. L'intégration dans main demeure bloquée, sans fusion. |
| G40-Q03 — indépendance des preuves | G39 : absence de contrôle du run/de la tentative pour les preuves téléchargées | Trois reçus de provenance CI; vérification des verdicts réels du graphe, même révision/run/tentative/événement, contrôle exact des 40 preuves G39. Refaire tous les jobs si une relance partielle mélange les tentatives. |
| G40-Q04 — dépendances et cluster jetable | Environnement local : PostgreSQL ≥15 absent; pnpm offline échoue faute de métadonnées du cache | Scripts RLS et métier effectivement tentés et refusés avant accès base. Installation offline réellement tentée sans scripts; aucune qualification SQL, build, audit complet ou navigateur n'est revendiquée. Exécuter via qualité GitHub. |
| G40-Q05 — validation externe | Aucune politique de clés indépendantes, preuve physique ou signature d'examinateur réel fournie | Vérificateur hors ligne G40, format contradictoire, refus de tout manque; examen/institution réels restant à organiser. |

## Provenance CI

Le workflow `tkd365-quality.yml` déclenche une qualité isolée sur push de la branche candidate, pull_request et workflow_dispatch. Il n'utilise pas `pull_request_target`, conserve les permissions contents:read et ne transmet pas de secrets de production. Les rapports sont collectés avec les trois reçus `g40-ci-job.json` (quick, business, full) pour établir 43 preuves attendues. Le collecteur exige les 40 validations G39, chaque reçu valide et les trois résultats de jobs GitHub « success ». Il refuse révision, run ID, tentative ou événement divergents, preuves absentes ou altérées et résultats échoués/ignorés.

Les fichiers `quality-results/reception/g40-collected.{json,md}` et `g40-manifest.json` sont publiés dans l'artefact de recette G39/G40 même si les preuves sont incomplètes, sous réserve que le job lui-même puisse démarrer. Le run ID doit être vérifié auprès de GitHub par le responsable externe, avec le SHA réel, l'état du workflow et ses artefacts. Une déclaration JSON seule ne prouve pas l'origine GitHub. Le manifeste doit être épinglé par un canal indépendant, et la rétention CI ne constitue pas un stockage WORM.

## Procès-verbal contradictoire et instruction externe

Le collecteur reste **NO-GO**. Une revue contradictoire externe est possible hors ligne, sur le même checkout et les artefacts extraits sous `quality-results/{quick,business,full}`. Les quatre rôles proposés, distincts par identité et clé Ed25519 dans une politique institutionnelle, sont :

- `technical` : recette SQL, build/navigateur et charge représentative;
- `infrastructure` : WORM physique et exercices multisites;
- `security` : revue indépendante des contrôles et de la garde des clés;
- `privacy` : minimisation, accès, rétention et protection des données.

Cette répartition est un choix de conception à valider par la Fédération; les clés doivent être détenues par les examinateurs mandatés, jamais générées ni enregistrées dans la CI. La politique JSON a les champs `schema: tkd365.g40.reviewer-policy.v1`, `reviewers` (quatre objets avec `role`, `assessor_sha256` et `public_key_der`, SPKI Ed25519 DER en base64 canonique). L'empreinte externe de la politique doit être obtenue indépendamment auprès de l'autorité compétente; contrôler également la compatibilité avec la politique de gouvernance G38 et les conflits d'intérêts.

Pour chacun des sept types G38, placer dans un dossier privé isolé :

- `<kind>/evidence.json` : preuve G38 valide de type `external_attestation`, chaque critère « passed » et empreinte du support;
- `<kind>/proofs/<criterion>.bin` : octets exacts de chaque support, au plus 8 Mio par preuve et 64 Mio au total (les supports plus grands doivent avoir un dossier probant borné et vérifié séparément);
- `<kind>/attestation.json` : `schema: tkd365.g40.assessment.v1`, `revision`, `manifest_sha256`, `kind`, `assessor_sha256`, `evidence_sha256`, `signed_at` (UTC milliseconde RFC3339), `verdict: passed`, `signature` (signature Ed25519 base64 canonique). Les octets à signer correspondent à `assessmentBytes` du module G40 (domaine séparé, ordre fixe). Les mesures et signatures doivent dater de moins de 30 jours; l'heure locale de vérification n'est pas un horodatage tiers certifié.

Commande de vérification, sans clé privée :

```sh
node scripts/release/g40-counter-reception.mjs verify REVISION MANIFEST_FILE INDEPENDENT_MANIFEST_SHA256 REVIEWER_POLICY_FILE INDEPENDENT_POLICY_SHA256 PRIVATE_ASSESSMENT_DIR
```

Une correspondance des signatures, empreintes et preuves ne vaut pas certification physique ou juridique. Même avec les sept attestations valides, résultat au plus `eligible-for-institutional-review`, publication bloquée et décision NO-GO. Un examinateur doit vérifier les mesures, les sites, la compétence et indépendance des signataires, l'horodatage de confiance G38, les preuves d'intégration et les écarts ouverts. Les preuves privées ne sont ni ajoutées à GitHub ni reproduites dans le PV.

## Tests réellement observés le 30 décembre 2026

- G39 sur révision authentique et corpus nécessaire vérifié : **555/555** tests autonomes réussis, contre 484/509 dans le workspace partiel antérieur.
- G39/G40 + pipeline après modifications : **20/20** tests, dont 7 nouveaux G40. Couverture : exécution commune, échec/absence/mélange de jobs, CI ciblée, signatures Ed25519 réelles mais clés et déclarations fictives, indépendance des rôles, contrôle des octets exacts, rejet des attestations laboratoire, périmées, non autorisées et supports altérés.
- RLS et recette métier locale : refus par absence de binaires PostgreSQL, sans connexion; installation offline avec scripts interdits : cache pnpm insuffisant. Cela ne prouve pas l'échec des scripts métiers sur un vrai cluster.
- Ni build intégral, ni audit des dépendances, ni navigateur, ni preuve SQL réelle, ni capacité nationale ou exercices physiques ne sont ici certifiés.

## Décision institutionnelle

**NO-GO provisoire** jusqu'à la recette SQL et CI intégrale, correction et requalification de tous les écarts, réception des attestations externes, résolution contrôlée du conflit d'intégration (sans fusion non autorisée), PV signé par les représentants compétents et décision institutionnelle explicite.

Le libre accès au portail citoyen, sans authentification ni paiement, n'est jamais remis en cause.
