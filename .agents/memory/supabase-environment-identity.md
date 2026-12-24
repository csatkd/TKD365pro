---
name: Supabase environment identity
description: Verify external Supabase target identity before any environment-specific SQL write.
---

Do not infer that development and production Supabase databases are separate from secret names alone. In this project, the named development URL has alternated between an endpoint matching production and a different endpoint missing TKD365's core schema. Compare actual database and app API project identities, then verify schema prerequisites before any write.

**Why:** A development-only write can affect production if the endpoint is shared; a separate but uninitialized project cannot safely accept an additive feature migration, and the app may still be configured for a different project.

**How to apply:** Before an external Supabase mutation, compare sanitized database endpoints and the app's browser/server API project references, require the intended distinct project, and inspect the migration's required tables, columns, and functions read-only. Never print or persist connection strings or credentials.
