---
name: Competition registration sources
description: Which registration records drive competition workflow prerequisites.
---

Competition workflow gates and bracket generation use `athlete_competition_entries`, keyed by `competition_id` and reviewed through `admin_approval_status`. `event_registrations` is the separate generic-events flow, keyed by `event_id`; it is not a substitute for competition entries.

**Why:** treating the generic event table as the competition source caused workflow queries to use columns the table does not have and silently block valid transitions.

**How to apply:** make competition prerequisites use the same entry table and approval field as bracket generation, and surface query errors as failed checks instead of interpreting missing counts as zero.

For day-of views, keep legacy Kyorugi registrations alongside shared competition entries; read Kyorugi bouts from `kyorugi_matches` and Poomsae/Cassé results from `referee_bouts` plus their discipline-specific score rows. Tatami slots have no discipline field, so infer one from category names only when the mapping is unambiguous.

**Why:** replacing the legacy Kyorugi roster would hide existing records, while treating Poomsae/Cassé as Kyorugi would misread their score model.

**How to apply:** retain separate source mappings per discipline and leave scheduled slots unclassified when their category name is ambiguous.
