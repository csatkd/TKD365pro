---
name: Supabase environment identity
description: Verify external Supabase target identity before any environment-specific SQL write.
---

Do not infer that development and production Supabase databases are separate from secret names alone. The project's `SUPABASE_DB_URL`, `SUPABASE_PRODUCTION_DB_URL`, and later `SUPABASE_DEVELOPMENT_DB_URL` were observed to resolve to the same host, database, and user; changing or adding a secret name did not create isolation. Compare sanitized endpoint identity and confirm which project a requested SQL write will affect.

**Why:** A write through any of those matching connection strings changes the same external database, including when the user authorizes only development.

**How to apply:** Before an external Supabase mutation, perform a read-only endpoint comparison, require a distinct development host/project reference from production, use the intended secret, and confirm target-specific authorization. Never print or persist connection strings or credentials.
