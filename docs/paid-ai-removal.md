# TKD365 Pro — Phase 14 : autonomie technologique

## Cartographie des dépendances retirées

| Point d'entrée ou dépendance | Traitement |
|---|---|
| Inscriptions des clubs : scan PDF/image | Suppression de l'extraction externe, lecture Base64, prompt, états, prévisualisation et bouton payant. Saisie manuelle, création/modification du dossier et téléversement/versionnement des justificatifs conservés. Il n'y a pas de nouvel OCR automatique. |
| Client | Suppression de `lib/ai/aiClient.ts`, `lib/ai/chatCompletion.ts`, `lib/hooks/useChat.ts`. |
| API | Suppression du module `legacy/llmCompletion.ts` et du fichier de route `legacy/routes/ai/chat-completion/route.ts`, retrait de son unique entrée dans la table de routes. L'ancien endpoint doit retourner 404 y compris avec une session ; aucun autre handler ou fournisseur en secours. |
| Fournisseurs | Les appels HTTP directs Anthropic, OpenAI, Gemini et Perplexity et les lectures de leurs clés sont retirés des sources actives. Aucun SDK IA n'était requis par le lockfile courant ; aucun changement des dependencies/overrides. |
| Configuration et diagnostics | Retrait d'Anthropic des intégrations et du contrôle de clé. Resend et Google Analytics conservés. |
| Analyse des performances | URL historique `/ai-performance-dashboard` et liens existants conservés pour compatibilité, libellé clarifié ; cette page indique l'absence de source de résultats raccordée au lieu de simuler des statistiques. |

## Assistant intelligent de compétition maintenu et enrichi

- Panneau du Centre de commandement : calcul déterministe à partir du planning et des relevés de compétition, intervalle entre créneaux, recherche, bilan et synthèses locales. Aucun modèle d'inférence, aucun crédit IA, aucun transfert de justificatif vers un fournisseur.
- Comparaison sur le même relevé des intervalles 0, 2, 5 et 10 minutes : heure de fin indicative, écart avec le scénario 0 minute, nombre de départs estimés décalés d'au moins 10 minutes. La comparaison complète est masquée si un tatami ou créneau est non vérifiable ou si la projection globale est indisponible. Aucun calcul ne modifie le planning, n'impose un temps de repos ou ne décide d'un transfert de tatami.
- Contrôles de fraîcheur, état réseau, garde-fous des files locales et isolation par compte/compétition conservés. Une prévision n'est pas un résultat officiel. Les lectures métier Supabase existantes restent nécessaires.
- Le rapprochement de références de match dans la supervision de phase 13 accepte aussi l'identifiant du créneau, comme le moteur de compétition existant, afin d'éviter un avertissement erroné pour les données compatibles.

## Contrôles

- Test autonome `paid-ai-removal.test.mjs` : fichiers supprimés, absence des appels fournisseurs/route/clients et SDK dans les sources actives et le lockfile, assistant local et workflows manuels maintenus. Le contrôle sur GitHub parcourt le checkout complet ; le contrôle rapide sur copie partielle ne couvre que ses sources disponibles.
- Recette API : l'ancien endpoint est testé avec et sans session, sans handler appelé. Toutes les autres politiques d'accès gardent leur matrice précédente.
- Audit des artefacts web et serveur : échec en présence d'une référence à un ancien endpoint, domaine des fournisseurs ou clé de configuration. Aucun contenu de document ni secret n'est imprimé.
- Recette navigateur : comparaison sur trois largeurs et suspension des projections lors d'une action locale non résolue. Nouveaux tests de comparaison, non-mutation et suppression lorsque la projection est incomplète. Les suites de phase 12/13 restent intégrées.

## Déploiement et limites

- Le retrait doit être fusionné, puis les builds web et API validés doivent être publiés ensemble. Un client ancien peut encore présenter l'ancien bouton jusqu'à actualisation ; le backend de cette version ne doit plus exécuter l'ancienne route. Ne pas utiliser la purge des files hors ligne pour actualiser le client.
- Aucun secret hébergeur n'est lu, changé ou supprimé. Après publication et contrôle des autres usages, le responsable pourra retirer les clés dédiées et révoquer celles qui ne servent plus. Le code ne peut pas confirmer les facturations ou les services externes à ce dépôt.
- L'archive historique `.migration-backup/` reste intacte et n'est pas une source de déploiement. Pas de réécriture de l'historique Git, pas de nettoyage des documents existants, aucune migration ni modification de données.
- La PR est empilée sur les phases précédentes ; attendre la recette complète et la revue avant toute fusion. Aucune mise en production automatique.
