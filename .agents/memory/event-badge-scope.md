---
name: Event check-in badge scope
description: Live Supabase relationship between generic events, competitions, and accreditation badges.
---

As verified on 2026-12-16, `accreditation_badges.competition_id` links badges to `competitions`, but `tkd_events` has neither a `competition_id` column nor a foreign-key relationship to `competitions`. The live schema also exposes no `event_competitions` relationship.

**Why:** generic event check-in cannot determine whether a competition-scoped badge belongs to the selected event. Accepting it based on badge validity or a matching title could admit a badge from another competition.

**How to apply:** verify the live schema before accepting a badge at an event. Until a trusted event-to-competition link exists, block accreditation badges in generic event check-in and offer QR licence scanning or manual lookup. Do not change global badge permissions or RLS to solve this page-level scope issue.
