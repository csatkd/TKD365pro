# TKD365 Pro — Phase 25 : contrôle et gouvernance documentaire

**Décision : NO-GO par défaut.** La phase 24 a réussi la recette CI sur la révision 57822315d2db. La phase 25 est un correctif à recetter, non déployé. Aucun accès à une base Supabase réelle, aucune donnée personnelle utilisée, aucune migration exécutée en production.

## Circuit sécurisé

1. Les quatre buckets privés et les règles de cloisonnement Phase 23 restent en place. Un dépôt UI utilise un nom aléatoire, jamais un écrasement.
2. Le serveur vérifie le JWT et le périmètre via le RPC Phase 23, avant toute opération privilégiée. Il récupère l'identifiant de l'objet courant. L'analyse serveur est obligatoire pour rattacher un nouveau fichier depuis l'UI et pour délivrer chaque fichier, y compris les références historiques compatibles.
3. Un lien Storage de 60 secondes **strictement interne** permet au serveur de lire un flux borné (10 Mio pour athlètes, 50 Mio pour documents club), sans redirection et sur l'origine Supabase configurée. Aucun jeton ou lien Storage ne revient au navigateur.
4. Détection de signature de fichier, extension et structure élémentaire, limites de taille et contrôle de certains conteneurs Word. Les archives Word contenant certaines formes de macros, les conteneurs ambigus et les formats inattendus sont refusés. Ce filtrage n'est pas un parseur exhaustif, une preuve d'authenticité ou un détecteur infaillible de fraude.
5. ClamAV local (`clamd`, protocole INSTREAM). Les octets ne sont transmis à aucun prestataire antivirus externe. Verdict incomplet, panne, délai ou configuration manquante = indisponible, jamais propre. Deux analyses simultanées max par processus, sans file d'attente non bornée. Un échec temporaire exige une nouvelle tentative.
6. Le verdict, empreinte SHA-256, motif générique, taille, MIME détecté et dates sont conservés dans un schéma privé. Le RPC service-only refuse l'identité d'un objet remplacé. Un résultat isolé reste isolé pour cet objet ; ne pas le réautoriser automatiquement. Le dépôt échoué peut laisser un objet privé sans métadonnées : l'inventaire le signale pour revue.
7. Le serveur revérifie la session et l'autorisation après contrôle et délivre les **mêmes octets analysés** ; jamais de nouveau téléchargement du chemin par le navigateur. Le frontend crée une URL Blob locale temporaire, révoquée après usage. Pas d'URL signée enregistrée. L'API et les clients ne mettent pas les documents en cache. Une copie déjà téléchargée ou affichée n'est pas révocable à distance.
8. Le rattachement des nouvelles références et la validation administrative des nouveaux statuts / références exigent un contrôle technique positif pour l'objet courant. Les validations historiques ne sont pas remises à zéro silencieusement ; les références anciennes sont à régulariser. Une réservation de suppression sérialise contrôle de validation et retrait de l'objet. Après un échec de suppression, conserver la réservation pour revue technique ; aucune relance aveugle.
9. Le journal Super Admin donne des agrégats (pas de noms, chemins, empreintes ou correspondances interclubs) : propres, isolés, indisponibles, non inspectés, suppressions à confirmer, groupes de fichiers identiques, références historiques et sans objet, certificats et licences expirant sous 30 jours, isolements à revoir. Les doublons binaires ne sont jamais fusionnés ou attribués automatiquement. Les avertissements à 30 jours sont également affichés à l'athlète sur ses propres échéances ; aucun envoi externe de données médicales.

## Configuration de recette : VPS / serveur Node

Installer une version maintenue de ClamAV et mettre à jour les signatures. L'API doit pouvoir utiliser **un socket Unix local** avec permissions limitées, par exemple :

```dotenv
# Injection dans la seule application Node — jamais VITE_* ni dépôt Git
TKD365_CLAMD_SOCKET=/run/clamav/clamd.ctl
# Alternative uniquement 127.0.0.1, pas de TCP public :
# TKD365_CLAMD_LOCAL_PORT=3310
```

Ne jamais exposer clamd sur Internet, partager son socket avec des applications non habilitées, ni utiliser un service AV public avec les documents de mineurs. Sur cPanel mutualisé, demander à l'hébergeur si l'accès local autorisé est possible ; sinon utiliser le backend Node sur VPS et conserver le frontend cPanel. Sans scanner disponible, **le service documentaire refuse les fichiers**, ce qui est volontaire. Aucun contournement permissif.

Configurer les limites ClamAV (au moins 50 Mio pour StreamMaxLength et MaxFileSize, MaxScanSize adapté aux conteneurs, seuils de récursion, de temps et d'archives), activer l'alerte de dépassement des limites et d'archives/documents chiffrés (vérifier les noms d'options dans la version installée), et contrôler la fraîcheur des signatures. Vérifier par essai que tout dépassement ou contenu chiffré ne reçoit pas un verdict OK. Les réponses clamd sont traitées avec limite et délai global. Examiner le dimensionnement mémoire / CPU, la limite de requêtes par identité et la capacité du reverse proxy en charge réelle ; le flux complet est conservé brièvement en mémoire pour éviter une substitution après analyse.

Documentation primaire : https://docs.clamav.net/manual/Usage/ClamdProtocol.html ; https://supabase.com/docs/reference/javascript/file-buckets-download.

## Gouvernance, conservation et régularisation

- L'isolement est **logique** : l'objet reste privé dans son bucket d'origine, le service refuse sa délivrance et sa suppression ordinaire. Une correction du fichier se fait par un nouvel objet, pas par modification de l'objet suspect.
- Le seuil de revue de 30 jours est un indicateur opérationnel proposé, pas un délai réglementaire ou une autorisation de purge. Les responsables doivent fixer les durées de conservation par catégorie, les procédures de gel juridique, d'effacement et d'incident. Aucune suppression automatique ni réattribution sur similarité.
- Pour les références historiques, consulter les agrégats, inventorier en environnement habilité avec preuve officielle du rattachement, régulariser vers `tkd-doc:` uniquement après contrôle. Les fichiers non identiques ne sont pas déclarés frauduleux. Même une empreinte identique peut être légitime ; aucune sanction automatique.
- Les contrôles AV réduisent le risque sans garantir l'absence de malware ou la validité médicale. La validation reste du ressort des agents habilités. Examiner séparément la protection des mineurs, les résultats publics, la politique de sauvegarde et la réglementation applicable.

## Ordre de recette (jamais en production pour les tests)

- Appliquer sur projet de **recette distinct**, avec données entièrement fictives, les fixes antérieurs puis `20261228_secure_registration_documents.sql` et ensuite `20261228_secure_registration_documents_inspection.sql`. Le frontend, l'API, le scanner et le SQL doivent être livrés ensemble ; ne jamais rétablir un bucket public. Les anciennes URL déjà émises peuvent exister jusqu'à leur expiration.
- `node scripts/security/run-rls-fixture.mjs` : fixture PostgreSQL jetable couvrant les rôles, verdicts synthétiques, réservation de suppression, doublons et compteurs ; aucune connexion réelle.
- `node scripts/quality/run-quality.mjs quick` : formats, limites, faux daemon local, erreurs, autorisation avant/après scan. `node scripts/quality/run-quality.mjs full` : CI complète.
- Recette opérateurs : PDF et images propres, certificat malformé, archive contrôlée, test antivirus standard inoffensif (en environnement de test), timeout, scanner arrêté, contenu chiffré, dépassement de taille et limite scanner, révocation de compte pendant scan, remplacement concurrent, téléchargement de club et aperçu photo, cPanel/VPS, historique et procédure de rétention.
- Vérifier le contrat Storage INSERT sans SELECT, l'impossibilité de construire un lien direct côté client et la non-divulgation des erreurs, l'absence de cache navigateur/proxy et le comportement multi-instance. Le scanner réel et Supabase Storage réel ne sont pas couverts par le faux daemon ni par la fixture.
- Décision GO uniquement après recette complète sur la révision exacte, scanner réellement opérationnel et responsabilités de conservation approuvées. Aucun déploiement direct.

## Phase 26

La [recette opérationnelle](phase26-operational-acceptance.md) couvre la saturation, la nouvelle livraison en flux, les tests multi-comptes et la sauvegarde/restauration fictive.
