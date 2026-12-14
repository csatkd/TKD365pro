---
name: Competition publication flow
description: Project decision for final results review, signature, and official publication.
---

The competition director reviews and signs the final results. The official results publication gate performs the workflow transition to `published`; direct publication controls should route to that gate instead. The transition API must require the latest director approval to be signed with a non-empty signature hash. Category publication controls, public result views, and official-results notifications must remain locked or filtered until the competition reaches `published`.

**Why:** the user selected the publication gate as the canonical final publisher and requires the official transition to happen only after the director signs. Direct REST access bypasses client filters, broad permissive policies remain open unless a restrictive policy intersects them, and owner-executed views can bypass base-table RLS.

**How to apply:** keep review/signature and official publication as separate steps. Do not use category-level leaderboard publication records as director approval. Keep category publishing and official-results notifications disabled before `published`; gate direct reads of per-competition result and derived-ranking tables with restrictive policies, phase-filter owner-executed public views, and keep staff access explicit. Aggregates without competition provenance need separate handling.
