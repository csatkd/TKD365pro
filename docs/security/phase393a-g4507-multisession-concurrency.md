# G45.07 — Concurrence multi-session des écritures financières

## Objet

Qualifier le comportement des opérations financières lorsque plusieurs connexions PostgreSQL indépendantes agissent simultanément. Le banc est exécuté par `scripts/schema/run-business-rehearsal.mjs` dans le cluster PostgreSQL jetable reconstruit par la CI.

## Scénarios couverts

### Courses à deux sessions

- **Rejeu identique simultané :** même identifiant et mêmes paramètres ; une seule transaction et une seule entrée de journal.
- **Collision d'identifiant :** même identifiant avec des montants différents ; une seule opération acceptée, l'autre reçoit le conflit métier explicite.
- **Clôture et écriture :** résultat cohérent avec un ordre sérialisé ; écriture incluse dans la clôture ou refusée comme période fermée.

### G45.07.02 — Verrous et charge bornée

- **Indépendance interclubs :** une session conserve le verrou transactionnel du club A. Une seconde vérification ne peut pas acquérir le verrou du club A, mais peut acquérir celui du club B. Les clés sont calculées avec la même expression `hashtextextended` que la fonction `tkd23_private.g45_finance_lock`.
- **Interruption brutale :** une session PostgreSQL détient le verrou du club A, puis son processus client est terminé par signal. Une nouvelle transaction doit pouvoir acquérir le même verrou après détection de la fermeture de connexion par PostgreSQL.
- **Charge bornée :** huit sessions clientes distinctes soumettent huit écritures uniques sur le même club. La recette vérifie huit transactions, huit lignes de journal et un total agrégé égal à huit unités.

Les sessions sont des processus clients PostgreSQL distincts. Les contrôles de verrou utilisent les primitives transactionnelles PostgreSQL ; les écritures financières passent par le RPC métier `g45_finance_book`.

## Résultats antérieurs

Sur le commit `e8c1379326a32e2a0b3787883d23fb1bed9a2877`, le workflow #427 a exécuté avec succès les courses à deux sessions et émis `PHASE393A_G45_CONCURRENCY_PASSED`. Cette preuve antérieure ne couvre pas les scénarios G45.07.02 ajoutés ensuite.

## Rapport attendu

Le rapport `phase393a-g45-concurrency.json` doit indiquer séparément :
- `exactReplay`, `changedReplay`, `closureSerialization` ;
- `clubLockIsolation`, `interruptedSessionLockRelease`, `boundedLoad` ;
- `sessionsPerRace: 2` et `boundedLoadSessions: 8` ;
- `productionAccess: 0` et `publication: "blocked"`.

Un marqueur de succès n'est recevable qu'après exécution réelle de la recette et validation du job PostgreSQL ciblé sur le SHA exact.

## Limites et garde-fous

Les scénarios de huit sessions constituent une charge bornée de régression, pas un benchmark de capacité ni un test de saturation. Ils ne démontrent ni disponibilité physique, ni continuité multisite, ni WORM, ni attestation indépendante, ni qualification institutionnelle.

Toutes les identités et données sont synthétiques. Le cluster local est détruit après la recette. Aucune connexion à Supabase de production, migration réelle, publication ou déploiement n'est autorisé. La PR #37 demeure ouverte et non fusionnée.

## Critères de clôture

G45.07 ne pourra être qualifiée sur le plan automatisé qu'après succès des tests Node, du scénario PostgreSQL jetable étendu, de l'audit de dépendances, du contrôle TypeScript, de la compilation et des tests navigateur sur le même SHA. La qualification de production et institutionnelle reste distincte et non accordée.
