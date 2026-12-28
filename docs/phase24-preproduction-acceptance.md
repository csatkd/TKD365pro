# TKD365 Pro — Phase 24 : recette de sécurité et décision de mise en service

**Périmètre :** dépôt GitHub uniquement. Pas de connexion à Supabase réel, pas de migration ni de publication en production. La phase 23 reste une proposition de changement soumise à validation.

## 1. Corrections apportées à la recette

- Les deux scénarios SQL utilisent des clusters PostgreSQL **indépendants**, jetables, sans port TCP ni variable de connexion héritée. Un rôle global créé par le scénario RLS/PSS ne peut plus contaminer le scénario documentaire. Chaque verdict est obligatoire.
- Le correctif documentaire est exécuté deux fois dans le scénario, afin de vérifier sa réapplication sans duplication.
- Le coach associé activement peut consulter le dossier dans son périmètre ; les anciennes politiques permissives ne doivent lui conférer aucun INSERT, UPDATE ou DELETE.
- Une pièce de dossier validée ne peut être supprimée directement par le client. Un club ne peut ni s'attribuer une validation, ni retirer celle d'un document approuvé.
- Le cœur de la décision API est testé sans réseau : authentification, configuration, autorisation/audit, durée de signature fixe, refus sans opération privilégiée, suppression et erreurs fournisseur non divulguées.
- Les écrans, l'identité graphique, le cycle sportif et la synchronisation différée sportive ne sont pas modifiés.

## 2. Scénarios à exécuter en environnement de recette distinct

Utiliser uniquement des comptes et données fictifs. Une installation locale avec PostgreSQL >= 15 permet de lancer la fixture (utilisateur OS non-root). Aucun dossier médical réel ni donnée de mineur réel n'est nécessaire.

```sh
node scripts/security/run-rls-fixture.mjs
node scripts/quality/run-quality.mjs quick
node scripts/quality/run-quality.mjs full
```

La recette complète produit `quality-results/full/report.md`. Un résultat positif doit correspondre à l'exacte révision candidate et ne vaut pas autorisation de production.

| ID | Profil / scénario | Résultat attendu | Preuve de recette |
|---|---|---|---|
| DOC-01 | Athlètes A et B, clubs différents | A lit et dépose pour A ; jamais pour B | Fixture SQL + API Storage de recette |
| DOC-02 | Clubs A et B, ligues différentes | Aucun accès transversal ; vérification du lien club | Fixture + parcours UI |
| DOC-03 | Coach roster actif, inactif, arbitre | Lecture limitée au roster actif ; aucun changement pour un coach | Fixture + comptes de recette |
| DOC-04 | Dossier club validé | Refus d'auto-validation, dévalidation et suppression directe par le club | Fixture + API et UI |
| DOC-05 | Authentification expirée / absente, compte désactivé | 401/403, aucune URL utilisable | Tests décision + API réelle de recette |
| DOC-06 | URL publique, URL signée directe côté navigateur | Refus ; URL API de 60 s seulement après autorisation journalisée | Fixture + Storage réel de recette |
| DOC-07 | Certificat remplacé, expiré, référence étrangère | Remise en attente, validation habilitée, aucun rattachement abusif | Fixture + parcours UI des trois inscriptions |
| DOC-08 | Mineur et date inconnue | Profil absent de l'annuaire public, vérification des exports et résultats concernés | Fixture + audit UI/export |
| DOC-09 | Journal | Décisions/grants et changements tracés ; super-admin seul ; pas de JWT/URL longue durée | Fixture + collecte contrôlée |
| DOC-10 | Références historiques / fichier absent | Refus sûr, signalement et régularisation manuelle ; aucune réattribution automatique | Recette métier |
| DOC-11 | MIME falsifié, fichier vide, trop volumineux, charge de test antivirus inoffensive | Rejet/quarantaine ; jamais de distribution avant contrôle serveur | Scanner et Storage de recette |
| DOC-12 | Réseau interrompu et session renouvelée | Aucune pièce sensible ni lien signé en cache hors ligne ; reprise sportive préservée | Essai navigateur/terminal réel |
| DOC-13 | Concurrence validation/suppression et changements de rôle | Pas de perte d'une preuve approuvée, revocation des accès futurs ; délai résiduel documenté | Essai concurrent de recette |
| DOC-14 | cPanel/VPS | HTTPS, secret exclusivement serveur, proxy sans cache, restauration testée | Preuves techniques de recette |
| DOC-15 | Gouvernance mineurs et conservation | Consentement/autorisation appropriés, accès minimal, procédure d'effacement et d'incident approuvées | Validation habilitée |

La fixture SQL n'émule pas l'intégralité de Supabase Storage, de GoTrue, du CDN ou du schéma déployé. Un grant d'accès n'est pas la preuve de remise effective des octets. Les liens existants doivent expirer et les logs de consultation effective doivent être vérifiés.

## 3. Règle de décision GO / NO-GO

**NO-GO par défaut** tant qu'un contrôle n'est pas démontré ou qu'une anomalie critique reste ouverte.

- Rapport CI complet réussi sur la révision exacte ; zéro test en échec ou sauté.
- Compatibilité confirmée par installation des migrations historiques dans un projet de recette distinct. Vérifier notamment que l'INSERT Storage sans SELECT est accepté et qu'aucune politique permissive ancienne ne rouvre les accès.
- Recette DOC-01 à DOC-15 avec preuve horodatée et responsable ; ne pas joindre de documents personnels aux preuves.
- Traitement des références anciennes, isolation des anomalies et stratégie de conservation approuvée.
- Contrôle **serveur** antivirus et détection du contenu effectivement configurés, vérifiés et opérés. Le filtrage MIME ou extension côté navigateur n'est pas une preuve d'innocuité. Cette phase n'installe pas de scanner ni ne prétend certifier ce contrôle.
- Sauvegarde/restauration vérifiée, rotation de secrets si nécessaire, audit de journalisation, plan de retour à une version **sécurisée** sans rouvrir les buckets.
- Validation distincte du responsable technique, du responsable métier et du référent protection des données ; les obligations applicables en Côte d'Ivoire doivent être examinées avec les responsables compétents.

## 4. Bordereau de recette à compléter

| Champ | Valeur attendue |
|---|---|
| Révision Git et référence du candidat | SHA exact |
| Environnement de recette (sans identifiants secrets) | Identifiant non sensible |
| Rapport CI et preuves DOC-01 à DOC-15 | Références internes |
| Anomalies bloquantes et décisions | Liste, propriétaire, échéance |
| Décision finale | NO-GO tant que toutes les preuves ne sont pas approuvées |
| Responsable technique, métier et protection des données | Nom / date / validation |

La mise en service ne fait pas partie de cette phase. Ne jamais lancer le workflow d'application SQL sur une base réelle pour compléter artificiellement une preuve de recette.

## Phase 25

Voir [contrôle et gouvernance documentaire](phase25-document-governance.md) : l’API délivre désormais les octets analysés, sans lien signé côté navigateur. Le scanner local et les preuves de recette sont obligatoires.
