---
name: Supabase schema drift vs. page code
description: The ported pages were written against columns/tables/enums that the live Supabase DB doesn't have; how to find and fix those mismatches.
---
- The live Supabase schema is the source of truth; page queries are fixed to match it, not the other way round.
  **Why:** the original app guessed many column/enum names (e.g. competitions has `name`/`comp_type`/`date_start`, status enum is French `à venir`/`en cours`/`terminée`). Fixes use PostgREST select aliases (`old:real`) so the JS field names keep working.
  **How to apply:** to audit, send each `.from()` query as a `limit=0` REST request with the anon key and read the error code (42703 column, 22P02 enum, PGRST200/201 relationships, PGRST205 missing table, 42P17 RLS recursion). PostgREST reports only the first error per query, so iterate.
- Several tables have duplicate FKs (`fk_xx_*` plus `*_fkey`); embeds need explicit `!<table>_<col>_fkey` hints or they fail with PGRST201.
- poomsae/casse registrations and final-results tables have no `athlete_id`; they are keyed by `athlete_name` / `athlete_license`.
- The anon key cannot run DDL. DB-side fixes are delivered as SQL in `supabase/fixes/` for the user to run in the Supabase SQL editor.
- Since 2026-12-13 a `SUPABASE_DB_URL` secret exists, but its password has unescaped special chars, so `psql "$SUPABASE_DB_URL"` fails host parsing. Split it into PGUSER/PGPASSWORD/PGHOST/PGPORT/PGDATABASE (password = text between first ':' after user and the LAST '@'). Test fix scripts by swapping COMMIT→ROLLBACK; never pass the real file to psql while testing (it commits).
  **Why:** a careless test run once applied the demo seed for real.
- Demo seed data (Championnat National Kyorugi 2026 set to « en cours ») uses ids prefixed `5eed0000-`; the seed script's header has the removal SQL.
- Several legacy DB notification triggers swallow enum/OLD errors as NOTICEs (casting `''` to an enum via `COALESCE(col, '')`, reading `OLD` on `INSERT`, or passing invalid `notification_type` strings). Competition notification triggers and `public.notify_role` are fixed via `supabase/fixes/`; always cast enum columns to `TEXT` before `COALESCE` and guard `OLD` with `TG_OP = 'UPDATE'`.
- `user_profiles` RLS recursed (42P17) on every query touching it; the fix is a SECURITY DEFINER `is_staff_user()` helper. Many other tables (tatami_match_slots, clubs embeds…) fail with 42P17 until that fix is applied.
- PostgreSQL permissive RLS policies combine with OR; adding a narrow policy does not restrict access while any broad `USING (true)` policy remains. Accreditation badges and scan logs now use active-role policies, but clubs still share badge visibility because the badge table has no `club_id`.
  **Why:** broad legacy policies remained on athlete records, club dossiers, and coach rosters after scoped policies existed; badge access also needed a role boundary.
  **How to apply:** inspect `pg_policies` for every relevant table, test both allowed and denied roles as `authenticated`, and assert that federation users retain intended cross-club access. Use fixtures only in a transaction that ends with `ROLLBACK`.
- Club-internal tables (budgets, transactions, documents, subscription plans) hold legacy rows with NULL `club_id`, and club screens often insert without `club_id`. Decision (2026-12-14): a BEFORE INSERT trigger fills `club_id` from the caller's club; NULL-club legacy rows stay visible only to their creator and federal staff.
  **Why:** strict club scoping without breaking existing screens or deleting data.
- The anon key is used server-side too: public API routes (e.g. staff e-mail confirmation) run as anon, so a table locked to staff needs a narrow SECURITY DEFINER RPC for that flow.
- ~34 tables referenced by pages never existed. Rule used (2026-12-13): rewire to the existing equivalent table whenever one exists; only create a table via supabase/fixes/ when nothing equivalent exists (only federations, permission_matrix_overrides, club_registration_participants, arbiter_* needed creating).
  **Why:** avoids parallel duplicate tables (e.g. a second tatami table would hide tatamis from the command center).
  **How to apply:** equivalents: events→tkd_events/competitions, match_slots/tatami_match_schedule→tatami_match_slots, competition_tatamis→tatami_sessions, weigh-ins→athlete_weigh_ins, live/final results→competition_final_results, rankings→historical_leaderboard, registrations→athlete_competition_entries. Re-audit by listing every `.from('x')` name and probing `x?limit=0` for PGRST205.
- athlete_federal_rankings.athlete_id points to user_profiles (mostly null); match on athlete_name instead.
- The audit is automated as the `supabase-queries` validation step (scripts package). It also checks insert/update/upsert object keys and literal filter values. Known errors live in a baseline JSON; only new errors fail.
  **Why:** many pending errors need the user's SQL fixes, so failing on all of them would block every task.
  **How to apply:** after fixing queries or after the user applies supabase/fixes SQL, rerun the check with `--update-baseline` to shrink the list.
- No-mock-fallback rule (2026-12-13): pages must show real counts (0 included), "—" when a source failed to load, and an empty state; exports must refuse to generate a file when there are no rows. Never substitute demo rows or hardcoded KPI numbers.
  **Why:** fake fallbacks hid empty/broken tables from federation staff.
- As of 2026-12-13 the user_profiles RLS recursion fix appears applied (42P17 errors vanished), which unmasks the next error in those queries (e.g. clubs.status enum is French: `actif`).

## Fix files are not proof of deployment
A SQL file in supabase/fixes/ may never have been run on the live project (seen with weigh-in triggers). Trigger functions that catch errors and only RAISE NOTICE fail silently.
**Why:** the app only has the anon key; fixes are applied by hand or with explicit approval.
**How to apply:** check live definitions via pg_get_functiondef before assuming a fix is live; transaction-plus-rollback checks in scripts/ surface trigger NOTICE failures.
