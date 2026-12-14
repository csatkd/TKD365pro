---
name: Tatami scheduling bridge
description: How published bracket sessions connect to tatami slots without changing the production schema.
---

Generated bracket sessions and legacy competition brackets are separate records. The tatami-slot foreign key targets only the legacy bracket table, so published Kyorugi sessions must not be written into that foreign key or mirrored without an explicit schema decision. Schedule their matches with a null bracket link and a deterministic `match_id` scoped to the session and athlete pair. When the published pairing changes or the session is unpublished, surface active unmatched slots for review instead of deleting them automatically.

**Why:** The existing schema has no direct foreign key from a tatami slot to a generated bracket session, and automatic deletion could erase a schedule someone still needs to review.

**How to apply:** Import only published Kyorugi sessions into tatami scheduling; retain deterministic pair identifiers and warn about active slots that no longer match a published pairing.

## Score entry identity

Use the stable tatami-slot UUID as the id for its `referee_bouts` and `match_scores` rows, and as `match_scores.bout_id`. Do not overwrite a score once a validation record exists.

**Why:** The current schema has no dedicated slot-to-score key or transaction RPC. Reusing the slot UUID makes retries idempotent without a production migration, while blocking reviewed results preserves the validation history.

**How to apply:** Upsert the two score rows using the slot UUID, then mark the slot complete only after both writes succeed. Route corrections through the validation flow.
