---
name: Production-first workflow
description: The user wants future TKD365 Pro changes to target the published application and production Supabase.
---

Treat the published TKD365 Pro application and its production Supabase project as the intended destination for future work.

**Why:** The user explicitly asked to work directly on the production version and confirmed that this includes both the application and database.

**How to apply:** Build code changes in the workspace and do not imply they are live until published. Before publishing, explain the user-visible impact and obtain confirmation. Before any production database write or migration, verify the target identity and impact, then obtain explicit confirmation for that operation. Never assume this standing direction authorizes a specific deployment or database mutation.
