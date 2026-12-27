---
name: Supabase queries module
description: Module centralisé de requêtes avec aliases PostgREST et hints FK pour absorber le schema drift.
---
- Emplacement : `artifacts/tkd365pro/src/lib/supabase/queries.ts`
- Rôle : fournir des helpers `selectCompetitions`, `selectAthleteEntries`, `selectTatamiSessions`, etc., et des utilitaires `selectWithAliases` / `isSchemaDriftError` / `humanizeSchemaError`.
- Tables et colonnes suivent le schéma live (source de vérité). Les aliases `jsName:dbName` permettent de garder les noms JS historiques.
- Hints FK dans `EMBEDS` pour éviter PGRST201 sur les relations ambiguës.
- Le module est **additif** : les pages existantes continuent d’utiliser `createClient()` + `.from()` directement. Migration progressive recommandée pour les écrans critiques (command center, scoring, weigh-in).
- Ne jamais introduire de mocks ou de fallbacks fictifs (règle no-mock-fallback).
