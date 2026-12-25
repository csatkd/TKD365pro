---
name: Federal reporting rules
description: What counts in federation statistics, finance totals and exports, and who may see them
---

Federation-wide statistics are shown only to federation and super-admin accounts. Sports results count only once the competition has passed official publication (and, in the shared results table, the row is published). Non-FCFA payments are excluded from totals and flagged; club internal bookkeeping is not federal finance.

**Why:** other roles read partial data under access rules, so their totals would pass for federal figures; draft results and demo payments in other currencies must not look official.

**How to apply:** reuse the shared federal report builder for new indicators rather than querying totals page by page.

Do not trust the stored paid amount on its own: several screens mark a fee paid without filling it, and payment declarations pre-fill it before any staff validation. Settled with no amount counts the amount due; unvalidated declarations and cancelled lines count nothing as collected.

**Why:** trusting the column both lost confirmed money and showed unverified or rejected payments as federal revenue.
