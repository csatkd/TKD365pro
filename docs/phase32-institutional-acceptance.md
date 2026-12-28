# TKD365 Pro — Phase 32 : qualification institutionnelle locale

## 1. Périmètre et décision

Suite à la préférence exprimée en phase 31 pour une démonstration locale isolée, préparer une **répétition opérationnelle encadrée**, suivie d'une revue humaine. Le code applicatif, l'architecture, les styles, les rôles et les fonctionnalités restent inchangés. Aucun compte ou projet réel, aucune migration, aucune mise en ligne. L'acceptation locale ne vaut ni préproduction ni certification de sécurité ni autorisation de pilote réel. Les phases [29](phase29-pilot-qualification.md), [30](phase30-pilot-launch.md) et [31](phase31-local-demonstration.md) restent les références.

Le kit lie chaque répétition à la révision Git exacte, au rapport Phase 31 et à l'inventaire des sept captures par SHA-256. La CI produit un registre **vide**, pas un procès-verbal signé. Répéter la recette si la révision ou les preuves changent. Ces empreintes détectent les différences entre dossiers ; elles ne démontrent pas l'identité de l'observateur ni l'authenticité d'une attestation.

## 2. Répétition proposée (45 minutes)

| Durée | Séquence | Participants proposés |
|---|---|---|
| 5 min | Préambule, limites et isolement, vérification du poste | Technique, protection des données |
| 5 min | Connexion visiteur et accès suspendu | Public, protection des données |
| 10 min | Centre de commandement, projection, parcours mobile | Fédération, organisation, club |
| 10 min | Tatami et PSS, comparaison arbitre/fédération, sans écriture | Arbitre, fédération |
| 5 min | Coupure/reconnexion simulée et preuves des refus d'écriture | Technique |
| 10 min | Questions, observations, bilan et décision de revue | Fédération, métier, clubs, représentants athlètes/public, protection |

Un ordinateur dédié, un navigateur isolé, uniquement des exemples fictifs. Les responsables utilisent les scènes et les captures existantes. Interrompre si une origine réelle, un compte réel ou une donnée réelle apparaît. Aucun document personnel ni mineur réel. Les observateurs club, athlète et public ne valident pas leurs parcours complets : ils donnent un avis sur ce qui est présenté. Les 20 exercices de la phase 30 sont prévus pour une recette séparée, pas pour la démo en lecture seule.

## 3. Préparer et examiner le kit

Sur une machine locale, dans un checkout propre de confiance (Node 24, pnpm et prérequis Phase 31) :

```sh
node scripts/quality/run-quality.mjs full
node scripts/release/manage-institutional-rehearsal.mjs --create-local-acceptance-kit /chemin/prive/recette-TKD365 SHA_GIT_COMPLET
```

Remplacer le chemin par un nouveau dossier privé **hors du dépôt**, dont le parent existe, et SHA_GIT_COMPLET par le SHA de `git rev-parse HEAD`. Le dossier n'est jamais écrasé. Les preuves se trouvent dans `quality-results/full/` de ce même checkout. Un rapport CI établi sur un commit de fusion temporaire différent ne remplace pas une recette locale à la révision exacte. Le kit contient :

- `grille-de-recette.md` : 12 critères, scènes, profils observateurs, attentes, statut à observer et références des anomalies ; imprimable.
- `registre.example.json` : registre vierge des résultats et anomalies, à copier hors dépôt.
- `preuves-demonstration.json` : référence du rapport de démonstration et inventaire des sept captures synthétiques (empreintes, dimensions logiques, noms).
- `referentiel-anomalies.json` : catégories, gravité, responsabilités et relecture distincte.

Exécuter les scènes du démonstrateur avec le lanceur de Phase 31. Pour le mobile, consulter la capture réelle de la CI ; le rejeu de reconnexion et les refus d'écriture sont contrôlés par la recette automatisée locale en mode fictif, pas en coupant un réseau de production. Si l'observation ne peut pas être faite, conserver `pending` ou `not-observed`.

## 4. Registre d'observations

Éditer une copie privée du modèle (ne pas modifier les champs d'en-tête ni remplacer les identifiants de contrôle). Un résultat est `pending`, `not-observed`, `passed` ou `failed`. Pour un constat passé/échoué, renseigner l'heure UTC ISO à millisecondes (exemple fictif : 2026-12-28T09:30:00.000Z), le rôle prévu dans la grille, et, en cas d'échec, le code d'anomalie correspondant. Ne pas préremplir à partir des résultats de CI. Conserver séparément, dans un circuit interne approuvé, les notes nécessaires à traiter une anomalie, avec minimisation et sans données sensibles.

Exemple d'anomalie **fictive** (registre à compléter, pas un fait constaté) :

```json
{"id":"OBS-001","check":"PSS_FED","category":"access","state":"open","detectedAt":"2026-12-28T09:30:00.000Z","resolvedAt":null,"retestedAt":null,"ownerRole":null,"reviewerRole":null}
```

| Catégorie | Niveau | Règle |
|---|---|---|
| isolation, access | P1 | Arrêt de la démonstration ; revue protection indépendante |
| continuity, workflow | P2 | Correction et nouveau test ; revue métier/fédérale |
| display | P3 | Correction et nouveau test ; revue club |

La gravité est dérivée, jamais librement modifiable. 100 incidents codés maximum, identifiant unique OBS-001 à OBS-999 ; absence de texte libre. Une anomalie d'affichage accessoire peut être enregistrée sur une autre scène, mais ne remplace pas la catégorie attendue d'un échec d'accès ou d'isolement. Si l'anomalie est clôturée, associer l'ordre constat → correction → nouveau test, le responsable et le relecteur distinct prévus. Le résultat passé doit être postérieur ou égal au nouveau test. Une correction du code ou du build impose une nouvelle révision / un nouveau dossier ; le registre ne gère pas l'historique inter-révisions. Conserver l'ancienne copie privée selon les règles locales de conservation. Une observation humaine peut être déclarée, mais le script ne vérifie pas la vérité de cette déclaration.

```sh
node scripts/release/manage-institutional-rehearsal.mjs --review-local-acceptance /chemin/prive/registre-complete.json SHA_GIT_COMPLET
```

| Verdict | Conséquence |
|---|---|
| invalid-register | Format, révision, empreintes, liens, rôles ou chronologie invalides ; recommencer la vérification |
| critical-stop | Au moins un P1 ouvert ; suspendre la démonstration |
| review-incomplete | Critère non passé ou anomalie ouverte ; revue non recevable |
| ready-for-human-review | Douze déclarations passées, aucun incident ouvert ; revue collégiale requise |

Aucun résultat ne change `publication: blocked`, `realDataPilot: blocked` ou `stagingApproval: not-granted`. Les responsables fonctionnel, technique, protection des données et fédéral examinent les observations, arrêt éventuel, actions, décision et réserves dans un procès-verbal privé distinct. Le script ne génère pas de signature et n'envoie rien au dépôt.

## 5. Recette automatisée et livrables

Le 31e contrôle full utilise les 30 résultats précédents et les sept captures Phase 31. Il vérifie les dossiers de démonstration, génère le kit, vérifie le refus du registre vide, puis exerce en mémoire un cas entièrement fictif de revue recevable (non persisté comme observation). Le fichier `phase32-institutional-rehearsal.json` et le sous-répertoire `phase32-institutional-*/kit` sont ajoutés à l'artefact GitHub Actions full. Marqueur `PHASE32_INSTITUTIONAL_KIT_PASSED`. Aucun compte, nom, contact, document, résultat utilisateur réel ou signature n'est inclus.

## 6. Étape suivante

Répéter sur le poste local avec les responsables et compléter le registre. Une fois la revue collégiale achevée, désigner et autoriser séparément l'hébergement et le projet Supabase de **recette** indépendants ; les 20 contrôles opérationnels Phase 29 demeurent bloquants. Les deux variantes cPanel/VPS restent proposées. Ne pas accéder aux environnements ou données réelles pour compléter le kit.

Les modèles et le contrôle hors ligne de la [phase 33](phase33-staging-isolation.md) permettent de préparer les deux options d'hébergement sans préjuger de la revue humaine.
