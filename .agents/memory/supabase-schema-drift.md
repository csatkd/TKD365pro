---
name: Supabase schema drift vs. page code
description: The ported pages were written against columns/tables/enums that the live Supabase DB doesn't have; how to find and fix those mismatches.
---
- The live Supabase schema is the source of truth; page queries are fixed to match it, not the other way round.
  **Why:** the original app guessed many column/enum names (e.g. competitions has `name`/`comp_type`/`date_start`, status enum is French `à venir`/`en cours`/`terminée`). Fixes use PostgREST select aliases (`old:real`) so the JS field names keep working.
  **How to apply:** to audit, send each `.from()` query as a `limit=0` REST request with the anon key and read the error code (42703 column, 22P02 enum, PGRST200/201 relationships, PGRST205 missing table, 42P17 RLS recursion). PostgREST reports only the first error per query, so iterate.
- Several tables have duplicate FKs (`fk_xx_*` plus `*_fkey`); embeds need explicit `!<table>_<col>_fkey` hints or they fail with PGRST201.
- poomsae/casse registrations and final-results tables have no `athlete_id`; they are keyed by `athlete_name` / `athlete_license`.
- The anon key cannot run DDL. DB-side fixes are delivered as SQL in `supabase/fixes/` for the user to run in the Supabase SQL editor (no DB credentials in the project as of 2026-12-13).
- `user_profiles` RLS recursed (42P17) on every query touching it; the fix is a SECURITY DEFINER `is_staff_user()` helper. ~30 tables referenced by pages never existed in any migration (e.g. `events`, `competition_registrations`, `match_slots`, `weigh_in_records`).
