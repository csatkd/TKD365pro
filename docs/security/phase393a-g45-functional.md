# A05.02.03–E06.03.05–G45 — consolidation des clubs, finance et modèles

## Révision de départ
G44 : `148ba4c279919f945c2f252d8eb81e3e06d05811`, [run 52752080733](https://github.com/csatkd/TKD365pro/actions/runs/52752080733), 4/4 jobs réussis, quatre ZIP contrôlés par SHA-256, rapports business/full identiques. Registre historique : 117 objets / 40 références résiduelles, 308/308 RLS, P0 identifié zéro. PR 37 ouverte et non fusionnable.

## Finance
- Registre isolé par club et année, liste des clubs autorisés via RPC et contrôles de réponses. Le club actif peut écrire uniquement pour lui-même ; les ligues et fédérations disposent de la seule consultation territoriale. Aucun droit acquis via JWT ou super-admin global.
- Création transactionnelle avec identifiant stable de rejeu et comparaison exacte du contenu. Mutation directe et suppression physique refusées. Rectification confirmée par montant signé opposé de même type, liée à l'original conservé, datée du jour UTC ; opération en attente annulée avec motif et journal. Répétition du même motif renvoie l'identifiant existant ; motif différent refusé. Aucun cache financier persistant ni rejeu automatique hors ligne.
- Archivage logique du budget, édition uniquement du budget non archivé dans une période ouverte. Clôture mensuelle définitive (période écoulée, aucune opération en attente), agrégats figés, verrou transactionnel par club, journal privé append-only des empreintes SHA-256 avant/après. Ces empreintes ne sont pas une signature ou attestation externe ; les clés, exports et consultation contradictoire restent à qualifier.
- UI : choix explicite du club, lecture seule des autorités, refus de réponse hors périmètre, gestion des résultats obsolètes, actions de correction/archivage/clôture sur l'interface existante. Pas de modification de la charte. Les nouvelles RPC et colonnes doivent être qualifiées ensemble avec le candidat avant toute installation ; pas de fallback permissif. En cas de réponse ambiguë, réessayer la même opération avant d'en créer une autre.

## Clubs et compétitions
- Quatre DDL historiques épinglées : design de carte, badge membre, scans, référentiel catégories combat (ce dernier fermé tant que les règles d'autorisation ne sont pas qualifiées).
- Réimplémentation du RPC de scan avec compte club actif et rattachement explicite, résultats étrangers/inconnus ou révoqués sans noms, journal minimal et compteur de scan autorisé, renouvellement QR obligatoire. Les secrets QR ne sont pas accessibles à la ligue, fédération ou public. Le frontend badges refuse la déduction de rattachement par propriété d'un club.
- Modèles événementiels : attribution serveur à l'unique fédération autorisée, CRUD limité à cette fédération ; aucune ancienne politique permissive. Le catalogue historique des catégories reste fermé.
- Tests SQL jetables : deux fédérations, trois ligues, quatre clubs, neuf identités, deux mineurs ; tests de refus, replay, clôture, contre-écritures, archive, contrôle des rôles, QR, non-divulgation et rollback. Navigateur : périmètre explicite, retry stable, perte de réseau, ligue en lecture seule ; transport HTTP synthétique, pas de Supabase externe.

## Réception
Deux reconstructions séparées, registre statique G45 recalculé (les nouveaux appels RPC changent l'inventaire, ne pas soustraire aveuglément les chiffres historiques) ; réception compare les rapports exacts et SHA du checkout. Les tests historiques G44/G43 et le portail public gratuit sans compte restent requis. Les paramètres cPanel/VPS restent des contrôles isolés, non des essais sur serveur.

## Restant à traiter
Pas de qualification runtime complète : gestion du personnel, portail parental, présence et activités intégrées, rattachement des anciennes écritures et pièces, confirmation métier de dossiers en attente, workflow de réouverture contrôlée de clôtures, conservation physique du journal, contrôle de concurrence sur plusieurs sessions et reprise après panne réelle restent à instruire. Les écritures financières ne sont volontairement pas mises en file offline ; les files sportives existantes ne sont pas modifiées. Pas de migration réelle, accès Supabase production, fusion, déploiement ou attestation indépendante simulée. La publication demeure bloquée.
