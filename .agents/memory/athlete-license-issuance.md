---
name: Athlete license issuance
description: Product rule for who creates official athlete profiles and when license numbers are assigned.
---

Only the Federation creates official athlete profiles. A public athlete registration receives its official number after federal approval; a profile created directly by the Federation receives its number at creation. Clubs and coaches may roster existing profiles but do not create official profiles. Historical imports retain their existing license numbers.

**Why:** the user confirmed federal approval as the normal issuance point, immediate issuance for direct federal creation, and creation reserved to the Federation.

**How to apply:** enforce the same rule in screens, Supabase RPCs, and athlete-table RLS. Do not generate official numbers in client code, and do not replace numbers supplied by historical imports.
