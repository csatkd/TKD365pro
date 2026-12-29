# TKD365 Pro — Phase 33 : préparation des environnements indépendants

## Périmètre et autorisation

Continuer après la [phase 32](phase32-institutional-acceptance.md), sans toucher à l'application, au schéma, aux styles, à la production ni à un compte hébergeur. Le porteur du projet a retenu les deux options cPanel/VPS, et auparavant une démonstration locale isolée. Aucune référence de projet de production n'est collectée par le script : l'opérateur fournit lui-même les identifiants publics dans un document privé (sans clé de production). La revue humaine Phase 32 reste à réaliser ; les dossiers produits ici **ne sont pas un feu vert**. Le code ne provisionne, ne résout aucun DNS, ne contacte aucun projet Supabase, ne démarre aucun service, ne construit aucun candidat réel.

## 1. Topologie à préparer

| Périmètre | Site | Projet Supabase | Données |
|---|---|---|---|
| Développement | Local fictif ou domaine indépendant | Aucun en fixture ; dédié en cloud | Fictives |
| Recette | HTTPS indépendant | Projet dédié, Auth, SQL, Storage | Fictives uniquement |
| Restauration | Aucun site public | Projet de test distinct des autres | Sauvegarde de recette fictive |
| Production | Existant, inchangé | Existant, inchangé | Jamais lu par ces outils |

Le format impose les références canoniques de projet hébergé (convention stricte de 20 caractères alphanumériques minuscules dans ce kit), et dérive l'origine de recette `https://REF.supabase.co`. Les références doivent être différentes ; les alias et domaines personnalisés de Supabase sont exclus de cette vérification pour éviter les ambiguïtés. Confirmer avec l'administrateur sur les tableaux de bord autorisés que les ressources sont effectivement distinctes. Une différence de chaîne ne prouve pas une isolation réseau ni l'appartenance des clés modernes au projet. Aucune inspection de la production n'est autorisée par cette phase.

Les comptes d'exécution/hébergement recette et production doivent être distincts. Les huit chemins déclarés (web, API, secrets et sauvegardes pour chaque environnement) sont absolus, distincts et non imbriqués ; cette règle conservatrice évite la publication accidentelle d'un dossier privé. C'est une **vérification syntaxique des déclarations**, pas un contrôle de fichiers, liens, permissions et isolation réels sur l'hôte distant. Le compte réel peut être un utilisateur dédié sur VPS ou un compte cPanel séparé ; si l'hébergeur mutualisé ne permet pas de garantir cela, ne pas lancer le pilote.

## 2. Deux options maintenues

| cPanel | VPS |
|---|---|
| Compte de recette distinct ; dossier web public limité aux fichiers compilés | Utilisateur système distinct, service Node non privilégié |
| Proxy même origine /api vers Node privé ; aucun secret sous public_html | Vhost TLS indépendant et proxy vers 127.0.0.1 |
| Scanner local privé, sinon API/scanner sur VPS derrière un proxy même origine | Scanner local avec permissions contrôlées |
| Installation Node et limites de l'hébergeur à vérifier, y compris port fixe loopback ; si non disponibles, utiliser une solution hybride | Pare-feu, TLS, arrêt contrôlé, redémarrage et sauvegarde à vérifier |

Les [modèles existants de phase 28](phase28-industrialisation.md) sont conservés. Ces deux options ne constituent pas une attestation de compatibilité cPanel/Passenger, Nginx ou systemd sur un hébergeur donné.

## 3. Générer un dossier privé

Avec Node 24, révision exacte et checkout de confiance propre, lancer la recette full (toujours en fixture) :

```sh
node scripts/quality/run-quality.mjs full
node scripts/release/manage-staging-layout.mjs --create-staging-layout-kit /chemin/prive/tkd365-recipe-cpanel SHA_GIT_COMPLET cpanel
node scripts/release/manage-staging-layout.mjs --create-staging-layout-kit /chemin/prive/tkd365-recipe-vps SHA_GIT_COMPLET vps
```

Choisir de nouveaux dossiers privés hors dépôt, hors racine web, parent existant. Le kit contient quatre fichiers :
- `topologie.example.json` : inventaire vide, à renseigner à partir des identifiants et comptes publics/administratifs connus localement ; aucun secret de production.
- `web.env.example` : uniquement valeurs publiques du build et paramètres techniques explicites.
- `api.env.example` : configuration serveur privée et valeurs de remplacement, sans clé réelle.
- `liste-preparation.md` : 11 actions, responsables proposés, conditions d'autorisation et préparation du pilote.

Copier les exemples en `topologie.json`, `web.env`, `api.env` dans le dossier choisi, droits 0600 (dossier 0700), protéger le poste et appliquer les permissions équivalentes sous Windows. Sur le poste local, les fichiers de configuration doivent être des fichiers ordinaires ; leurs valeurs ne sont ni imprimées, ni copiées au dépôt. Ne jamais les sourcer, les charger dans un shell ou les transmettre à un tiers. Le parseur impose une seule déclaration non citée `CLE=valeur` par ligne ; commentaires sur ligne séparée, aucun export, interpolation, espace dans la valeur, duplicata ou commande. Les valeurs autorisées du web sont NODE_ENV, PORT, BASE_PATH et les trois VITE nécessaires ; aucune clé serveur, télémétrie facultative ou variable inconnue. L'API a une liste fermée ; les identifiants de messagerie, paiement, télémétrie et SQL direct sont exclus du périmètre isolé initial. Les secrets optionnels PSS, CRON, session et opérateur doivent être distincts et structurés ; leur force réelle et appartenance au projet doivent être examinées par le responsable technique. La clé publique est cohérente entre web et API ; le préflight Phase 28 reste appliqué.

**Attention :** certaines fonctions historiques (notamment récupération de mot de passe avec accès SQL direct, envoi ou paiement) resteront indisponibles ou non qualifiées dans ce périmètre initial. Autoriser et qualifier séparément leurs dépendances dans un environnement de recette réel, sans activer d'envoi aux personnes. L'absence de clé Resend/SMTP dans le fichier API ne neutralise pas à elle seule Auth, les webhooks ou les prestataires : vérifier leurs paramètres effectifs et les flux sortants avant toute connexion.

```sh
node scripts/release/manage-staging-layout.mjs --review-staging-layout /chemin/prive/tkd365-recipe-cpanel SHA_GIT_COMPLET cpanel
```

Même commande pour VPS. 16 contrôles de structure et les 15 contrôles antérieurs de phase 28 sont évalués ; le lanceur opérateur ajoute un contrôle de présence de fichiers dotenv Vite locaux pouvant surcharger les valeurs (sans lire leur contenu). Seuls les noms de contrôles et états sont imprimés. Les modèles vides sont refusés ; le mode opérateur refuse les sites de démonstration réservés. `configuration-reviewable` signifie **recevable pour examen humain**, pas autorisation de construire, déployer ni qualifier un site. Le mécanisme ne contrôle pas les variables déjà présentes dans le processus hôte, les chemins résolus à distance, les ressources réelles, DNS, TLS ou les politiques Supabase. Pour les builds futurs, préparer un processus avec environnement minimal explicitement autorisé et vérifier la configuration effective et l'absence de secrets ; aucun script de build candidat automatique n'est proposé ici.

## 4. Préparation du premier pilote — préconditions non acquises

11 actions de préparation, recensées dans le dossier : autorisation ; inventaire ; hébergeur ; Auth ; SQL ; Storage/scanner ; réseau/proxy ; intégrations ; restauration ; candidat ; recette pilote. Le schéma SQL reste reconstitué à partir du dépôt ; ne pas appliquer de migration sur un projet inconnu. Préparer la restauration dans le projet dédié, comparer inventaire d'octets et intégrité des données fictives, puis retester RLS et droits. Les phases [29](phase29-pilot-qualification.md) et [30](phase30-pilot-launch.md) demeurent applicables (20 contrôles, 25/50/100 comptes, rôles et parcours synthétiques). Aucun procès-verbal ni contrôle de phase 32 n'est rempli automatiquement. La qualification du vrai matériel PSS nécessite un équipement d'essai autorisé.

## 5. Preuves et CI

Le 32e contrôle full consomme les 31 résultats précédents et le rapport Phase 32, vérifie que la revue humaine est toujours à réaliser, puis génère les deux dossiers vierges dans `quality-results/full/phase33-staging-*/cpanel` et `.../vps`. Il refuse les modèles non renseignés, exerce un jeu purement synthétique dans un dossier temporaire, bloque un projet de restauration confondu avec la production, supprime le dossier de test, et écrit `phase33-staging-layout.json`. Le marqueur `PHASE33_STAGING_LAYOUT_PASSED` ne certifie pas un hébergement. Les exemples exportés ne contiennent pas de secret effectif.

La prochaine action réelle doit être décidée par le porteur du projet : identifier et autoriser un environnement de **recette** distinct, s'assurer de la revue locale, puis qualifier les services avec le responsable technique. Publication, pilote avec données réelles et autorisation de préproduction restent bloqués.

La [phase 34](phase34-controlled-candidate.md) complète cette préparation avec un lanceur de compilation contrôlée et un inventaire SQL à partir des sources versionnées, sans déploiement automatique.
