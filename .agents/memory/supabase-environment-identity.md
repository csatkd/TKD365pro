---
name: Supabase environment identity
description: Verify external Supabase target identity before any environment-specific SQL write.
---

Do not infer that development and production Supabase databases are separate from secret names alone. In this project, the original development and production URLs shared an endpoint; a later dedicated development URL was distinct but pointed to a database missing TKD365's core schema. Verify both endpoint isolation and the target schema prerequisites before any write.

**Why:** Matching connection strings can make a development-only write affect production, while a separate but uninitialized project cannot safely accept an additive feature migration.

**How to apply:** Before an external Supabase mutation, compare sanitized endpoints, require the intended distinct project, and inspect the migration's required tables, columns, and functions read-only. Never print or persist connection strings or credentials.
