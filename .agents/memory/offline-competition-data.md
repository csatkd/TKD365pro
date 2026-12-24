---
name: Offline competition data
description: Rules for protecting competition snapshots and queued actions during weak connectivity and account changes.
---

Competition-day read snapshots must be scoped to both the signed-in account and competition. Pending action queues must also be account-scoped, but must not be deleted on sign-out: unsynced scores or attendance records are user data, not disposable cache.

Unsubmitted live-score drafts stay local and are scoped to account, competition, discipline, and match. Restoring one is explicit, never submits it, and must compare the saved pairing baseline with the current server pairing first. A restored Kyorugi timer stays paused.

Conflict archives are separate from score submissions. Mark a local score archived only after an idempotent authenticated Supabase RPC records the snapshot and referee confirmation; derive actor and time on the server, keep the audit row immutable, and never replay an archived score.

**Why:** Clearing pending actions during logout or silently replaying an unscoped queue can lose work or attribute a result to the wrong account. A server receipt makes local archival auditable without changing an official result or producing duplicate history rows on retry. Existing bracket-generation queues are legacy and unscoped, so do not replay them automatically.

**How to apply:** Clear snapshots and cached reference lists on sign-out or session expiry; preserve pending action queues for the owning account. Require explicit confirmation before adopting legacy unscoped actions, and surface conflicts without overwriting server or validated results. Keep score-form recovery separate from queued submissions and refuse stale draft restoration when the pairing changed. If the archive RPC fails, keep the item conflicted and retry with the same local action ID.
