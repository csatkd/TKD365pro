---
name: Pre-competition go/no-go sources
description: Which tables the workflow gates and the staff Go/No-Go checklist must read, and the fail-closed rule.
---

The server transition prerequisites, the workflow tab guards, and the staff Go/No-Go checklist must read the same live tables: published draws = `competition_brackets` (publication_status published) + `bracket_generation_sessions` (status published); tatami schedule = `tatami_match_slots` (not cancelled); referee coverage = `arbiter_availability_slots` status 'disponible' per scheduled tatami; matches = `kyorugi_matches` + `tatami_match_slots` + `referee_bouts`. Tables like `competition_draws`, `tatami_match_schedule`, `match_results` do not exist in the live schema.

Weigh-in applies only to approved Kyorugi entries (`athlete_competition_entries.weigh_in_status`). A failed read is always a failed/blocking check, never a zero count.

**Why:** the old gates queried non-existent tables and swallowed errors, so failed reads became 0 and some guards passed silently.

**How to apply:** when adding or changing a gate, update the server route, the shared state machine copy (web and api-server copies are identical), and the checklist together.
