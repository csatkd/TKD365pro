# Phase 22 — Accès documentaire à la demande

Branche candidate, sans migration ni connexion à Supabase. La correction du contrôle TypeScript API de la PR #28 sépare les projections Supabase littérales, sans modifier la condition stricte account_locked=false des saisies de score.

## Périmètre
- Certificats : fiche athlète et portail athlète, y compris les fichiers listés dans athlete-documents.
- Documents : bibliothèque des clubs.
- Photos : composant partagé EntityVisual pour les références Storage sensibles, ainsi que les uploads des fiches athlète et utilisateur. Les logos club/ligue/fédération conservent leur voie publique historique.
- Les routes, classes CSS, tables, colonnes, champs et données existantes sont conservés. Aucun remplacement en masse des URLs en base. Les écritures conservent le format historique des locateurs tant que tous les consommateurs n'ont pas migré ; les nouveaux locateurs temporaires du portail sont au format storage://bucket/key. Un ancien lien signé est relu comme locateur uniquement, jamais réutilisé comme autorisation.

## Contrôles
Le locateur est validé avant accès : origine configurée, bucket autorisé, clé exacte, pas de traversée, d'encodage imbriqué ou de redirection. Une signature de 120 s est demandée avec la session client à chaque consultation ; la réponse doit elle aussi correspondre à l'objet attendu. Un échec ou l'absence de session ne revient jamais à une URL publique. Téléchargement via fetch no-store, sans redirection ni referrer ; le Blob temporaire est libéré. Les photos protégées utilisent un Blob local en mémoire, révoqué hors ligne, à la déconnexion, au changement de compte ou au démontage. L'état visible devient le visuel de secours existant. Le service worker existant exclut déjà /storage/v1/ de son cache ; aucune file offline de nouveaux documents. La validation de dépôt contrôle extension, type MIME, taille et signature initiale ; les formats bureautiques ZIP/OLE ne font pas l'objet d'une analyse interne ou antivirus. Les limites locales sont 5 Mio photo, 10 Mio certificat et 50 Mio document club ; un serveur peut imposer une limite plus stricte. La validation ne remplace pas les politiques serveur.
 
## Limites et conditions d'acceptation
- Ce chantier ne rend pas privés les buckets réels : les configurations, RLS, objets et associations exactes ne sont pas attestés. Les locateurs historiques restent lisibles par des consommateurs non migrés ; aucune affirmation d'étanchéité globale ni de révocation des anciennes URLs publiques.
- Les autres consommateurs, notamment inscriptions (certificats médicaux), affichage direct d'images, gestion des inscriptions clubs et documents fédéraux, nécessitent encore un inventaire exhaustif et une migration progressive. Les anciens URL d'une origine différente ou chemins non compatibles sont refusés dans les vues migrées ; ils doivent être régularisés de façon contrôlée, sans inventer de références.
- Les aperçus privés nécessitent internet et une session valide ; le mode hors ligne opérationnel de la compétition demeure inchangé. Les fichiers déjà téléchargés restent hors du contrôle de l'application.
- La signature temporaire est un jeton porteur : le délai de 120 s réduit la fenêtre mais ne révoque pas une signature déjà émise. Le client ne prouve pas que la ressource est autorisée ; la politique Storage doit le garantir.
- Les fichiers incohérents entre stockage et métadonnées et les échecs d'upload suivi d'une mise à jour DB restent à traiter par une procédure de rapprochement sans suppression automatique. Pas d'audit serveur durable ici, et aucune journalisation des tokens ni chemins sensibles ajoutée.
- Avant fusion de livraison, exiger la réussite intégrale du pipeline, puis recette autorisée en environnement isolé avec données fictives : athlète A/B, club A/B, compte verrouillé, visiteur, expiration, refus serveur, upload et consultation. Aucune opération réelle ne doit être exécutée sans autorisation distincte.
