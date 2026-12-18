---
name: PostgREST schema refresh
description: Keeps PostgREST metadata current after manually applied Supabase schema fixes.
---

For Supabase SQL fixes that change REST-exposed schema (tables, columns, functions, or views), finish with `NOTIFY pgrst, 'reload schema';`. In transactional scripts, place it after `COMMIT`.

**Why:** These fixes are applied manually to an external Supabase project; without a cache refresh, REST requests can continue to report missing tables or columns after the DDL succeeds.

**How to apply:** Add the notification to schema-changing scripts under `supabase/fixes/`. Omit it for scripts that only change data and do not affect PostgREST metadata.
