---
name: QR access at weigh-ins
description: Role boundary for QR-based athlete identification during weigh-ins.
---

Only federation and league roles may identify athletes by QR during weigh-ins. Masters retain access to the rest of the weigh-in module but do not get the QR lookup action.

**Why:** the user chose “Fédération et ligue seulement” when asked which roles can identify athletes by QR.

**How to apply:** show the QR action only when the authenticated profile role is `federation` or `ligue`; do not add masters without the user's approval.
