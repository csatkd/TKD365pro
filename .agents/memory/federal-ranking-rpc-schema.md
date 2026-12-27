---
name: Federal ranking RPC schema checks
description: Live-schema constraint for the database-owned federal ranking snapshot function.
---

The deployed federal ranking snapshot RPC can drift from the checked-in SQL even when the frontend query checker passes. The live Kyorugi, Poomsae, and Cassé final-result tables do not all expose the same athlete identifiers; verify their actual columns before changing the RPC or its joins.

**Why:** A transactional test of the live RPC surfaced a missing `athlete_id` reference before a federal snapshot could run.

**How to apply:** Add integration coverage that invokes the published-phase RPC against temporary results in a rolled-back transaction, and inspect live table columns and keys before preparing any SQL correction. Get explicit approval before applying SQL to Supabase.

Do not merge federal rankings by display name, even within a club.

**Why:** The approved migration preserves legacy standings without source history. Their names are not proof of identity, and a registration's athlete record is not a user profile.

**How to apply:** Prefer verified profile or athlete links. Leave ambiguous legacy entries separate until reconciled.
