---
name: Supabase environment identity
description: Verify external Supabase target identity before any environment-specific SQL write.
---

Do not infer that development and production are separate databases from secret names alone. Compare sanitized endpoint identity and confirm which project a requested SQL write will affect.

**Why:** The development and production Supabase secrets in this project were observed to share the same host, database, and user, so a write through the development secret also appears through the production secret.

**How to apply:** Before an external Supabase mutation, perform a read-only endpoint comparison, use the intended secret, and confirm target-specific authorization. Never print or persist connection strings or credentials.
