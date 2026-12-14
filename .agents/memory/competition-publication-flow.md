---
name: Competition publication flow
description: Project decision for final results review, signature, and official publication.
---

The competition director reviews and signs the final results. The official results publication gate performs the workflow transition to `published`; direct publication controls should route to that gate instead. The transition API must require the latest director approval to be signed with a non-empty signature hash.

**Why:** the user selected the publication gate as the canonical final publisher and requires the official transition to happen only after the director signs.

**How to apply:** keep review/signature and official publication as separate steps. Do not use category-level leaderboard publication records as director approval.
