---
name: Federal ranking RPC schema checks
description: Live-schema constraint for the database-owned federal ranking snapshot function.
---

The federal ranking snapshot RPC is stored in Supabase, outside the repository. Its SQL can drift from the live discipline-result tables even when the frontend query checker passes. The live Kyorugi, Poomsae, and Cassé final-result tables do not all expose the same athlete identifiers; verify their actual columns before changing the RPC or its joins.

**Why:** A transactional test of the live RPC surfaced a missing `athlete_id` reference before a federal snapshot could run.

**How to apply:** Add integration coverage that invokes the published-phase RPC against temporary results in a rolled-back transaction, and inspect live table columns and keys before preparing any SQL correction. Get explicit approval before applying SQL to Supabase.
