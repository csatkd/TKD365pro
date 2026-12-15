---
name: Competition registration sources
description: Which registration records drive competition workflow prerequisites.
---

Competition workflow gates and bracket generation use `athlete_competition_entries`, keyed by `competition_id` and reviewed through `admin_approval_status`. `event_registrations` is the separate generic-events flow, keyed by `event_id`; it is not a substitute for competition entries.

**Why:** treating the generic event table as the competition source caused workflow queries to use columns the table does not have and silently block valid transitions.

**How to apply:** make competition prerequisites use the same entry table and approval field as bracket generation, and surface query errors as failed checks instead of interpreting missing counts as zero.
