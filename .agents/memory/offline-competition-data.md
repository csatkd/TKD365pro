---
name: Offline competition data
description: Rules for protecting competition snapshots and queued actions during weak connectivity and account changes.
---

Competition-day read snapshots must be scoped to both the signed-in account and competition. Pending action queues must also be account-scoped, but must not be deleted on sign-out: unsynced scores or attendance records are user data, not disposable cache.

**Why:** Clearing pending actions during logout or silently replaying an unscoped queue can lose work or attribute a result to the wrong account. Existing bracket-generation queues are legacy and unscoped, so do not replay them automatically.

**How to apply:** Clear snapshots and cached reference lists on sign-out or session expiry; preserve pending action queues for the owning account. Require explicit confirmation before adopting legacy unscoped actions, and surface conflicts without overwriting server or validated results.
