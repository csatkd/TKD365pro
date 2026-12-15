---
name: Pre-competition go/no-go sources
description: Which tables the workflow gates and the staff Go/No-Go checklist must read, and the fail-closed rule.
---

The server transition prerequisites, the workflow tab guards, and the staff Go/No-Go checklist must read the same live tables: published draws = `competition_brackets` (publication_status published) + `bracket_generation_sessions` (status published); tatami schedule = `tatami_match_slots` (not cancelled); referee coverage = `arbiter_availability_slots` status 'disponible' per scheduled tatami; matches = `kyorugi_matches` + `tatami_match_slots` + `referee_bouts`. Tables like `competition_draws`, `tatami_match_schedule`, `match_results` do not exist in the live schema.

Weigh-in applies only to approved Kyorugi entries (`athlete_competition_entries.weigh_in_status`). A failed read is always a failed/blocking check, never a zero count.

**Why:** the old gates queried non-existent tables and swallowed errors, so failed reads became 0 and some guards passed silently.

**How to apply:** when adding or changing a gate, update the server route, the shared state machine copy (web and api-server copies are identical), and the checklist together.

Only federation and super_admin accounts may request a forced phase transition. The API must enforce this regardless of the UI, and every forced transition must include a written reason saved in the workflow audit log. Publication and archiving cannot be forced.

**Why:** the product owner chose a narrow override policy so a league-level account cannot bypass lifecycle checks, and the reason remains attributable for review.

**How to apply:** keep the UI role affordance in sync, but treat the API's role check and required reason as the security boundary.

Bracket-table writes should be restricted to Federation, League, admin, and super-admin roles through `public.is_staff_user()`. This is the selected RLS scope; clubs, coaches, and masters are not included.

**Why:** the user selected the existing staff predicate for write access after identifying that broad authenticated policies let non-staff bypass UI guards.

**How to apply:** use restrictive write policies so broad permissive policies cannot grant inserts, updates, or deletes; preserve current SELECT behavior. Obtain explicit approval before applying the SQL to Supabase.
