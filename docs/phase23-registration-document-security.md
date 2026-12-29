# TKD365 Pro — Phase 23 : inscriptions et pièces justificatives

**Statut : correctif de code à recetter. Ne pas appliquer directement en production.**
Base : dépôt principal à la révision d913b208. Aucune lecture de la base réelle, clé ou dossier d'athlète ; aucune migration appliquée.

## A. Constat du dépôt

- Les migrations historiques des buckets `athlete-certificates` et `club-registration-docs` contiennent des politiques larges. Les fixes précédents protègent des métadonnées, mais une URL de stockage ou une requête directe peut suivre un chemin différent.
- Les écrans d'inscription, suivi, revue et portail généraient des URL publiques, ou des URL signées côté navigateur à durée longue. L'upload dans l'auto-inscription était exécuté deux fois.
- Un certificat médical pouvait être déclaré valide sur la seule base de sa date d'expiration. L'absence de décision distincte était particulièrement problématique pour les mineurs.
- `athlete-files` mélangeait les photos de profil et les certificats. Les protéger exige que les photos du répertoire public utilisent le visuel automatique quand le compte ne dispose pas du droit.

## B. Chaîne de sécurité

1. Références nouvelles : `tkd-doc:<bucket>/<chemin>` sans URL publique, jeton ni nom personnel dans les nouveaux noms de fichiers. Fichier unique, pas d'écrasement. Limites de type/volume et cache découragé.
2. SQL : buckets privés, politiques **restrictives** en plus des politiques déjà présentes, lecture, suppression et mise à jour directes refusées. Insertion limitée au périmètre autorisé. Les autres buckets ne sont pas modifiés.
3. API `POST /api/documents/access` : JWT vérifié explicitement, RPC de contrôle et journalisation côté données, signature côté API pour 60 secondes (aucune durée fournie par le client). Une demande refusée ne transmet aucun fichier. La clé privilégiée `SUPABASE_SERVICE_ROLE_KEY` est exclusivement serveur ; si elle manque, l'API répond 503, sans repli public.
4. Références historiques : seuls les liens Storage du projet courant et des quatre buckets autorisés sont convertis en chemins, à la consultation. Une URL externe, un lien ambigu, un chemin héritant d'un autre périmètre ou une référence sans objet ne sont jamais ouverts automatiquement. Les anciens chemins chargés par un agent pour un autre athlète peuvent nécessiter une régularisation explicite.
5. Les nouvelles références sont contrôlées par rapport à l'objet et à l'identité officielle du dossier. Validation documentaire réservée aux agents habilités, remplacement remettant l'état en attente. L'écran fédéral existant propose la validation du certificat de profil avec contrôle de concurrence sur l'URL et la date.
6. Audit privé : autorisations et refus de demande, demandes de suppression, insertions/modifications/suppressions de métadonnées. Consultation des 100 dernières traces dans le journal Super Admin. Le journal ne contient pas les octets du document ni une URL signée. Une autorisation enregistrée ne prouve pas qu'un utilisateur a effectivement ouvert/téléchargé les octets ; conserver les traces Storage/serveur selon la politique de rétention validée.
7. Annuaire public : les profils mineurs et ceux dont la date de naissance est inconnue restent privés. Les comptes habilités conservent l'annuaire interne. Cette phase ne masque pas rétroactivement les noms publiés dans les résultats sportifs.

## C. Matrice cible (documents)

| Profil actif | Lecture | Dépôt |
|---|---|---|
| Athlète | Ses pièces | Ses propres pièces |
| Club | Athlètes et dossiers de son club vérifié | Même périmètre |
| Coach | Athlètes de son roster actif | Non pour les fichiers privés |
| Ligue | Clubs de sa ligue | Même périmètre |
| Fédération / Super Admin | Périmètre fédéral | Périmètre fédéral |
| Arbitre, spectateur, profil inactif | Non | Non |
| Super Admin | Journal documentaire | Pas de modification du journal via client |

Les règles SQL de base restent en vigueur ; aucun rôle n'obtient d'autorité documentaire par une simple déclaration du client. Les dossiers de club déjà validés ne sont pas supprimables via le circuit documentaire.

## D. Recette avant activation

- Dans un projet **isolé et synthétique** : appliquer les fixes antérieurs dans l'ordre prévu, puis le SQL Phase 23. Exécuter la fixture PostgreSQL intégrée au plan complet, puis contrôler avec deux clubs, deux ligues, un coach affecté/non affecté, athlètes majeurs/mineurs, un compte désactivé et un super-admin.
- Vérifier le contrat Storage réel sur les uploads INSERT sans SELECT, le refus d'un lien public ou d'une signature directe, le téléchargement API, la suppression d'une pièce non validée et le refus d'une pièce validée. Vérifier le montant maximal, la conformité MIME et les statuts sur les trois circuits d'inscription.
- Vérifier cPanel/VPS : injecter `SUPABASE_SERVICE_ROLE_KEY` pour l'API Node uniquement (jamais `VITE_*`, fichier public, historique Git, log, ou navigateur). Créer l'environnement de recette avant activation ; vérifier que l'API et le frontend partagent le même projet. Ne pas configurer la clé de production pour les tests. Une clé server-only a des privilèges larges : limitation stricte des routes, rotation et contrôle d'accès opérationnel.
- Le correctif privatisant les buckets et le frontend constituent une livraison coordonnée. Prévoir une fenêtre de maintenance ; ne pas rétablir de bucket public en cas de problème. Utiliser une sauvegarde et un plan de retour à une version sécurisée.
- Vider les anciennes caches CDN selon la procédure Supabase ; les anciens liens signés peuvent fonctionner jusqu'à leur expiration et les copies exportées antérieurement ne sont pas récupérables.
- Traiter les références historiques : utiliser l'inventaire de déploiement en lecture **agrégée**, puis isoler les anomalies. Vérifier chaque rattachement sur preuve officielle ; ne pas réattribuer sur nom, email, licence ou simple correspondance textuelle. Re-téléverser les pièces douteuses dans le bon dossier, avec revue humaine. Ne pas supprimer d'objet orphelin sans politique de conservation approuvée.
- Avant le GO production : recette réelle des permissions ; audit de conservation/effacement et consentement parental, analyse antivirus/magic bytes côté serveur, journalisation du téléchargement au niveau fournisseur. Le filtrage MIME du bucket et du navigateur n'est pas une analyse de contenu ; aucune certification réglementaire n'est revendiquée.
- Les documents sensibles exigent la connexion. Ne pas mettre en cache les fichiers, jetons, certificats ou pièces médicales dans les queues hors ligne ; l'offline-first sportif existant demeure intact.

## E. Vérifications réalisées dans cet espace

- Tests autonomes des références, du contrat API, des types/tailles et des garde-fous SQL : intégrés à la suite rapide.
- Recette SQL authentique ajoutée au runner PostgreSQL jetable. Elle ne lance jamais de connexion externe.
- Installation locale des dépendances bloquée par cache de métadonnées pnpm indisponible ; la compilation complète et les essais navigateur restent à exécuter en CI. Les binaires PostgreSQL ne sont pas installés ici ; le résultat SQL doit être confirmé en CI avant fusion.

## F. Recette Phase 24

Le plan de recette et la décision de mise en service sont documentés dans [Phase 24 — recette de préproduction](phase24-preproduction-acceptance.md). Aucun GO avant les preuves de recette distincte.
