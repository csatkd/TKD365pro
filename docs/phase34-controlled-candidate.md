# TKD365 Pro — Phase 34 : candidat de livraison contrôlé et inventaire SQL

## 1. Périmètre

Suite aux phases 27–33, préparer une livraison candidate **hors ligne**, sans déploiement, authentification, migration, lecture de données ou accès à un projet Supabase réel. Le code fonctionnel et les styles ne changent pas. La phase 32 (revue institutionnelle humaine) et la phase 33 (désignation et autorisation d'une recette réellement indépendante) restent des préconditions de mise en service. Les deux voies cPanel et VPS demeurent compatibles avec le format de transfert prévu ; aucun hôte réel n'est certifié.

La CI reconstruit une fois le web et l'API avec une configuration de forme candidate **fictive**, dans un répertoire temporaire isolé. Aucun service n'est démarré avec ces valeurs. Le build et la livraison candidate sont supprimés à la fin de la répétition ; seuls l'inventaire SQL et le rapport de vérification sont archivés dans GitHub Actions. Les 32 étapes précédentes couvrent déjà les scénarios métier, les rôles, les refus documentaires, le cycle de compétition, le scoring, les files locales, les charges fictives et la démonstration navigateur ; la Phase 34 n'est pas une recette de bout en bout avec un projet réel.

## 2. Lancement local sur une recette désignée

Une fois que l'administrateur a identifié le projet de recette et autorisé la préparation du candidat, réaliser les étapes sur un poste local approuvé, avec Node 24 et les dépendances verrouillées installées. Le checkout de confiance doit être propre, au SHA Git exact (pas un rapport CI d'une révision de fusion différente). Préparer le dossier privé de configuration d'après la [phase 33](phase33-staging-isolation.md), hors dépôt et racine web, avec les trois fichiers topologie.json, web.env, api.env, droits 0600. Ne jamais envoyer ces fichiers ni les clés dans GitHub ou dans la conversation. Le dossier de sortie doit être neuf, hors dépôt, avec parent existant.

```sh
node scripts/quality/run-quality.mjs full
node scripts/release/manage-staging-layout.mjs --review-staging-layout /chemin/prive/recette SHA_GIT_COMPLET vps
node scripts/release/manage-controlled-candidate.mjs --prepare-staging-candidate /chemin/prive/recette /chemin/prive/livraison-34 SHA_GIT_COMPLET vps
```

Pour cPanel, remplacer le dernier paramètre par cpanel et utiliser les configurations de cette voie. Aucun script n'effectue un installateur ou n'exécute du SQL. La vérification structurelle de la configuration ne vaut pas une autorisation de préparer, transférer ou ouvrir un service : confirmer séparément les ressources et les paramètres effectifs avec les responsables. Le script ne démarre pas l'application et n'envoie rien à un prestataire.

### Séparation du build et des secrets

Le lanceur lit et revalide les trois fichiers Phase 33, sans les sourcer. Le processus Vite reçoit exclusivement les six variables publiques/techniques de la liste autorisée en plus d'un environnement hôte minimal ; le build API ne reçoit aucune clé Supabase ou variable runtime de recette. Les clés privées, PSS, cron, jetons opérateur et identifiants de récupération restent en mémoire dans le processus de contrôle pour vérifier leur absence des fichiers audités. Aucun secret n'est imprimé, écrit dans la preuve ni injecté dans la compilation. La présence de fichiers dotenv Vite locaux potentiellement surchargés entraîne un refus. Le garde de réseau Node bloque les connexions non locales des builds Node ; ce garde ne constitue pas un pare-feu système pour binaires natifs. Exécuter sur un poste de confiance à réseau isolé, dépendances déjà installées, et ne pas activer de connexion réelle.

Le build API conserve son comportement par défaut ; l'option explicite --output-dir exige un chemin absolu neuf et ne supprime aucun dossier antérieur. Vite et esbuild produisent leurs fichiers dans un répertoire temporaire distinct du build fixture ; ils n'écrasent ni ne réutilisent les artefacts de démonstration. Le candidat est audité (budget initial, configuration publique, absence de fixtures, secret patterns, inventaire), puis les octets sont contrôlés pour les valeurs littérales des secrets déclarés et les hôtes canoniques des autres projets. Il ne s'agit pas d'une preuve de non-exfiltration, d'un détecteur de tous secrets encodés ou d'un audit de toutes URL historiques. La légitimité des paramètres et des clés modernes reste à vérifier par l'opérateur.

## 3. Dossier candidat et preuve indépendante

Le dossier neuf contient :
- handoff-candidate-.../web/ (seuls fichiers web, publiables uniquement après autorisation séparée) ;
- handoff-candidate-.../api/ (fichiers API privés ; jamais sous la racine web) ;
- handoff-candidate-.../release-artifacts.json (inventaire des fichiers, SHA-256, mêmes conventions qu'à la Phase 15/29) ;
- original-evidence/ : candidate-record.json, quality-report.json, staging-report.json, release-artifacts.json, sql-inventory.json.

Conserver original-evidence/ sur un canal indépendant et de confiance avant transfert, jamais avec la seule copie de la livraison. La preuve associe la révision, le type d'hébergement, les empreintes des rapports et du manifeste, l'inventaire SQL et l'empreinte des valeurs publiques de build. Elle ne contient ni configuration privée, ni clés, ni approbation humaine. Un SHA-256 ne remplace pas la signature ou la confiance dans le canal d'origine. Le manifeste de la livraison n'est pas une source de vérité à lui seul.

Après copie sur un support contrôlé, vérifier à partir de la preuve originale indépendante et du checkout exact :

```sh
node scripts/release/manage-controlled-candidate.mjs --verify-staging-candidate /chemin/prive/handoff-candidate-... /chemin/prive/original-evidence SHA_GIT_COMPLET vps
```

Un fichier ajouté, manquant, modifié, un manifeste différent ou une preuve dont les empreintes ne concordent pas est refusé. Le vérificateur refuse un dossier synthétique en mode opérateur. Ne jamais réémettre la preuve pour autoriser des octets modifiés. Cette commande ne transfère, ne publie ni ne démarre quoi que ce soit.

## 4. Inventaire de reconstruction SQL à partir du dépôt

Deux ensembles versionnés ont été identifiés :
- .migration-backup/supabase/migrations : migrations historiques ;
- supabase/fixes : correctifs ultérieurs.

Le script recense exclusivement les fichiers SQL à la révision Git, vérifie la concordance du blob Git avec les octets locaux, taille et SHA-256, et signale les noms explicitement spécifiques à la production ou au développement et ceux évoquant des jeux de données de test. Les avertissements lexicaux signalent aussi des motifs de modification de données, DDL destructif, sécurité/privilèges, Auth/Storage. Ils peuvent relever de commentaires ou de corps de fonctions et comporter des faux positifs/négatifs : ce n'est pas un parseur SQL. Aucun texte SQL ni valeur issue des scripts n'est exporté dans le rapport.

Cette liste n'est pas un ordre d'exécution et n'est pas un schéma consolidé exécutable ; les variantes ne sont pas interchangeables et les fichiers de jeu de données doivent être écartés ou revus. Le workflow existant de correctifs de production ne doit pas être déclenché. Priorité suivante, avec administrateur et base de recette explicitement autorisée : reconstituer les dépendances, inventorier les objets et préconditions depuis les sources, établir une séquence revue, vérifier sur une base jetable, contrôler RLS/Auth/Storage et restauration. Ne pas importer de comptes réels, de seeds historiques non contrôlés ni de pièces. La validation des fixtures PostgreSQL existantes n'est pas la validation de toutes les migrations.

## 5. Recette automatisée

Le 33e contrôle full exige les 32 contrôles antérieurs, en particulier le rapport Phase 33. Il reconstruit réellement Vite/esbuild, audite et prépare la copie, vérifie le transfert avec la preuve indépendante puis modifie un fichier web synthétique et vérifie le refus. Aucun build candidat, manifeste candidat ni clé fictive ne sont livrés dans l'artefact CI. Le rapport `phase34-candidate-rehearsal.json` et `phase34-sql-inventory.json` restent disponibles dans l'artefact full. Le marqueur `PHASE34_CANDIDATE_REHEARSAL_PASSED` signifie que la répétition a réussi, pas que l'environnement ou le schéma réels sont prêts.

La phase 29 demeure le contrôle du pilote : 20 validations, trois paliers, restauration et revue collégiale sur recette distincte. Publication, pilote réel, migration et approbation de préproduction sont toujours bloqués.
