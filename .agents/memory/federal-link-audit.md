---
name: Federal record-link audit
description: Durable audit expectations for athlete and club association changes.
---
- A first federal confirmation is meaningful even when it matches the club already entered by a user. Preserve that confirmation and later corrections as separate history entries.
  **Why:** registrations may contain an unverified club claim before federal review; the history must show who confirmed it, not only when the stored ID changed.
  **How to apply:** keep the audit actor and timestamp database-owned, capture previous and new athlete/club references, and test link confirmation and correction in a rollback transaction.
