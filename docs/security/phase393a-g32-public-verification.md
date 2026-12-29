# A05.02.03-E06.03.05-G32 — Portail national public de vérification documentaire

## État et portée
Candidat GitHub exclusivement, PR 37 / branche security/phase-23-registration-documents. Aucune migration sur un projet Supabase, aucun accès de production, aucune fusion ou publication. La qualification intégrale G31 puis G32 reste une condition préalable. Les registres réels et l'historique n'ont pas été manipulés.

## Parcours public, gratuit et sans compte
- `/verify-documents` (nouveau portail), `/verify-license` et `/verify-institutional` (anciennes routes conservées).
- Entrées depuis l'accueil public, l'écran de connexion et les QR des documents authentifiés.
- Licences : UUID du document délivré, numéro imprimé exact et empreinte SHA-256 du reçu fédéral. Le numéro seul et les alias historiques ne lancent jamais de recherche.
- Diplômes de grades et de médailles, attestations de participation et PV de résultats : référence opaque + empreinte exacte, issue des registres scellés Phase39/391. Les QR historiques référence seule restent utilisables si l'empreinte est saisie.
- Nouveau QR : fragment #type=…&ref=…&sha=… ; compatible avec un déploiement sous-répertoire BASE_URL ; aucune référence dans les paramètres de requête. Le QR ne contient pas le numéro de licence, qui est saisi sur le formulaire. Une comparaison avec le document original demeure indispensable.
- Les preuves de licences déjà délivrées sont affichées dans le passeport privé autorisé G31, sans fabriquer de nouvelle licence ni certifier rétroactivement un document importé. Les documents fédéraux non enregistrés dans un registre scellé ne deviennent pas publics.
- Vérification en ligne uniquement, jamais via le cache hors ligne ; annulation de requête au démontage, perte de connexion ou expiration. Pas de persistance locale de résultat par ce portail. Google Analytics est désactivé pour les parcours du portail ; configuration de collecte et de logs à auditer avant production, notamment les scripts tiers éventuellement préchargés par une autre page.

## Trust boundary
La fonction phase393a_g32_verify_document(text,uuid,text,text) est SECURITY DEFINER, search_path fixe, et seule exposée pour les trois parcours ci-dessus à anon et authenticated. Elle invoque les anciennes fonctions en interne ; leurs droits directs sont retirés pour éviter un contournement du plafond, des preuves ou du reçu. Les anciens écrans privés restent protégés. Ne pas appliquer la couche SQL sans la version frontend correspondante. Les éventuels consommateurs externes des anciennes RPC doivent être recensés et migrés avant mise en production.

La réponse est limitée à un statut indisponible/occupé, ou un contrôle authentifié (type, état documentaire, période indiquée pour la licence, version des documents, date UTC, UUID aléatoire du reçu, scellement). Aucun nom, photo, date de naissance, UUID personne, numéro courant, alias, contenu du dossier, empreinte source, justificatif, résultat sportif détaillé ou droit sportif n'est retourné. Les données supplémentaires provoquent le rejet côté client. Un document révoqué ou remplacé peut être authentique sans être en vigueur ; une licence « dans les dates indiquées » ne prouve pas une éligibilité actuelle. Ne jamais déduire l'identité du porteur d'un QR.

## Historisation, scellement, limitation
Deux nouvelles tables RLS sans accès direct aux rôles clients : quota partagé par minute UTC et reçus immuables des correspondances authentifiées. Le plafond de sécurité de départ est fixé à **120 contrôles syntaxiquement valides/minute** pour l'ensemble des catégories et rôles ; son incrément transactionnel est atomique. Une limite globale est volontairement un dernier garde-fou, non un service anti-abus complet : un acteur peut saturer cette capacité. Avant production, ajouter une limitation par source vérifiée en bordure (cPanel/VPS ou passerelle API Supabase), protections anti-bot accessibles, body limit, délais et supervision, sans faire confiance à X-Forwarded-For fourni par un internaute ; empêcher l'accès direct non borné aux endpoints de vérification et interdire les préférences de rollback client en production. Aucun contrôle de sécurité dépend d'un CAPTCHA ou compte utilisateur pour le parcours normal. Dimensionner et tester en charge.

Seul un résultat exact reçoit un reçu horodaté UTC et un SHA-256 sur représentation canonique interne (identifiant aléatoire, date, type, état, période, version, engagement de preuve par reçu et déni de validation d'éligibilité). Les échecs consomment le quota agrégé, ne créent pas de reçu. Le registre ne conserve aucune référence source brute, empreinte de document brute, identité, adresse IP ou numéro. Un engagement SHA-256 salé par UUID aléatoire du reçu lie le résultat à la preuve complète, sans stocker cette dernière ; il est pseudonyme et non anonyme, recomputable uniquement si la preuve exacte est connue. Les reçus ne sont pas des dossiers de recherche documentaire. Le hash garantit la cohérence d'intégrité interne et les triggers bloquent UPDATE/DELETE ordinaires ; il ne constitue ni signature électronique qualifiée, ni horodatage tiers, ni WORM, ni garantie contre un propriétaire privilégié. L'archivage probant externe, la durée institutionnelle de conservation, la supervision et les limites de stockage restent à adopter. Le portail ne valide pas les octets d'un PDF ni une identité.

## Qualification
- Tests autonomes Node : `node --test scripts/tests/phase393a-g31-public-license.test.mjs scripts/tests/phase393a-g32-public-portal.test.mjs`.
- Recette PostgreSQL jetable : couche G32 après les G29-G31, preuves réelles synthétiques historiques, grade, document révoqué/pending, preuve incorrecte, anonymat, quota partagé y compris deux sessions concurrentes, scellement, interdiction accès/écriture directs et rollback des fixtures. En CI seulement, aucune donnée ni instance réelle. Marqueur `PHASE393A_G32_PROBES_PASSED`.
- Vérification TypeScript, build, recette navigateur, contrôle offline-first et cPanel/VPS via workflow qualité normal.
- G32 ajoute 2 tables ; toute nouvelle mesure de réconciliation structurelle doit venir du rapport PostgreSQL CI réel. Les résultats Node ne suffisent pas pour autoriser production.

**NO-GO production** tant que G31/G32 n'ont pas leurs preuves CI, la protection périmétrique, le dimensionnement, la recette humaine (accessibilité et QR mobile) et la validation fédérale des règles de confidentialité, d'historisation et de publication.

### Résultats locaux sur les fichiers de travail
- 9/9 tests G31/G32 ciblés réussis ; syntaxe Node du lanceur de recette vérifiée.
- 10/12 tests `ui-route-access` réussis ; les deux tests de couverture exhaustive des liens et du menu ne sont pas concluants dans le répertoire partiel (29 liens examinés, `TopBar.tsx` absent). Leur verdict relève du dépôt complet en CI.
- Aucun serveur PostgreSQL local n'est disponible dans ce répertoire. Les probes SQL, TypeScript intégral, build et recette navigateur ne sont pas déclarés réussis avant leurs résultats réels.

### Régression étendue après correction d'ordre des fixtures
Les 20 tests autonomes des suites Phase39, Phase39.1, Phase39.2, G31 et G32 ont réussi sur les fichiers récupérés du dépôt ; syntaxe du lanceur Node vérifiée. Les tests G32 rollback-only sont exécutés avant la création des fixtures concurrentes persistantes G29-G31, et le moteur refuse même une collision de références entre registres non publiés et publiés. Les 21 fichiers de code/tests de cette intervention ont été relus par empreinte Git sur le head publié. Aucun verdict PostgreSQL ni CI intégral n'est annoncé sans un workflow de la révision finale.
