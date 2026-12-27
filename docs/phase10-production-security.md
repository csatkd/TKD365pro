# Phase 10 — Revue de sécurité avant publication

Ce guide est générique. Ne pas publier de résultats d'audit d'une instance réelle, de données utilisateur, de clés, de définitions sensibles ou de vulnérabilités non remédiées dans un dépôt public. Remettre les observations au propriétaire par canal privé autorisé.

## Checklist de préparation

- Vérifier l'activation de RLS sur les tables exposées, ainsi que les privilèges, politiques, vues, RPC et politiques Realtime. Vérifier les droits effectifs par rôle : une RLS activée ne prouve pas l'isolation. Examiner les vues et fonctions exécutées avec les droits du propriétaire au cas par cas, sans révocations globales.
- Confirmer les droits de saisie de scores, l'isolation des compétitions, les sessions tatami et les identités des intégrations matérielles. Préserver les opérations légitimes de planning et de supervision ainsi que les files hors ligne. Vérifier les accès via UI, API et RPC avec des données synthétiques autorisées.
- Prioriser les mesures de performance à partir de plans d'exécution et de latences représentatives ; ne jamais supprimer automatiquement des index ou modifier des politiques en production.
- Conserver les secrets serveur hors du navigateur, du dépôt et des journaux. Ne jamais distribuer de clé privilégiée aux appareils. Compiler et auditer le candidat avec une cible Supabase confirmée indépendamment.
- Vérifier la sauvegarde DB **et** Storage, le retour arrière, la compatibilité matériel et la fenêtre hors compétition.
- Aucune migration ni publication automatique. Une recette automatisée réussie ne suffit pas à autoriser une publication. Le propriétaire doit valider explicitement la sécurité, la restauration, la recette terrain et la diffusion.

## Contrat PSS

L'ingestion utilise la politique d'autorisation existante. Les messages doivent contenir un UUID de compétition, un numéro de tatami positif, les deux scores et les deux pénalités entiers non négatifs ; le chronomètre et le numéro de round optionnels sont validés. Un retour `synchronized: false` signale que la propagation du tableau n'a pas été confirmée. Utiliser la méthode d'authentification autorisée et une session unique. Les champs bruts arbitraires ne sont pas conservés. Adapter les intégrations existantes avant déploiement ; la recette sur matériel réel et les droits effectifs restent à vérifier, et l'enregistrement/propagation ne constituent pas une transaction atomique.

Références : [RLS Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [conseillers](https://supabase.com/docs/guides/database/database-advisors), [checklist de production](https://supabase.com/docs/guides/deployment/going-into-prod), [sauvegardes](https://supabase.com/docs/guides/platform/backups).
