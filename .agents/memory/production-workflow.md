---
name: Production-only workflow
description: The user wants TKD365 Pro work to use production only and ignore the development environment.
---

Use the published TKD365 Pro application and production Supabase as the only environment for TKD365 Pro work. Ignore the development environment and do not switch the app to a development Supabase project.

**Why:** The user explicitly instructed that the application should be developed using only production and that development mode should be ignored.

**How to apply:** Use production configuration for permitted read-only checks. Build code changes in the workspace, but do not imply they are live until published. Before publishing, explain the user-visible impact and obtain confirmation. Before any production database write or migration, verify the target identity and impact, then obtain explicit confirmation for that operation. Never assume this standing direction authorizes a specific deployment or database mutation.
