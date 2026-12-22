---
name: Event and club badge scope
description: Keep club membership access cards separate from competition and event accreditation badges.
---

As verified on 2026-12-16, `accreditation_badges.competition_id` links badges to `competitions`, but `tkd_events` has neither a `competition_id` column nor a foreign-key relationship to `competitions`. The live schema also exposes no `event_competitions` relationship.

**Why:** generic event check-in cannot determine whether a competition-scoped badge belongs to the selected event. Accepting it based on badge validity or a matching title could admit a badge from another competition.

**How to apply:** verify the live schema before accepting a badge at an event. Until a trusted event-to-competition link exists, block accreditation badges in generic event check-in and offer QR licence scanning or manual lookup. Do not change global badge permissions or RLS to solve this page-level scope issue.

Club membership access badges are a separate credential from event accreditations. Their access decision must use the member’s current club and membership status; do not reuse event badge tables, scanners, or scan histories.

**Why:** the user requires clubs to manage their own member access cards independently from badges and accreditations issued for competitions, grade exams, and other events.

**How to apply:** use a dedicated club-member badge data model and club-scoped scan flow. Keep event accreditation behavior and permissions unchanged.

Keep club-activity attendance and competition/event check-in as separate workflows. A shared overview may be considered later, but it must not merge their underlying records, badge credentials, or access rules.

**Why:** the user chose separate attendance paths for club activities and competitions/events.

**How to apply:** extend each workflow independently; when adding QR attendance to club activities, use club-member badges and validate the member’s club and activity registration server-side.
