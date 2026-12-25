---
name: Supabase environment identity
description: Verify external Supabase target identity before any environment-specific SQL write.
---

Do not infer that development and production Supabase databases are separate from secret names alone. In this project, the named development URL has alternated between an endpoint matching production and a different endpoint missing TKD365's core schema. Compare actual database and app API project identities, then verify schema prerequisites before any write. A migration file marked “not applied” is not authoritative: production may already contain its columns, functions, and triggers.

**Why:** A development-only write can affect production if the endpoint is shared; a separate but uninitialized project cannot safely accept an additive feature migration, and the app may still be configured for a different project. Production already had the tatami-call schema even though its SQL copy still said it was unapplied.

**How to apply:** Before an external Supabase mutation, compare sanitized database endpoints and the app's browser/server API project references, then inspect required tables, columns, functions, trigger definitions, grants, and live-work status read-only. Skip already-applied migrations. Never print or persist connection strings or credentials.

When connecting through `psql`, parse the URI into `PG*` variables without logging them; percent-decode the password before assigning `PGPASSWORD`. The app's project reference may be encoded in either `db.<ref>.supabase.co` or a pooler username such as `postgres.<ref>`.
