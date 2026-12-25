---
name: Poomsae official scoring
description: Canonical score source and judge assignment model for Poomsae competitions.
---

Use multi-judge scoring as the official Poomsae score source. Assign each active referee to a numbered judge slot through official competition-and-tatami assignments. Preserve historic five-judge panels; allow seven only when the competition’s frozen WT profile explicitly permits it. Trim one high and one low mark separately for each score component. Casse keeps its separate three-to-five-judge rules. Final results must come from finalized aggregates and pass the signed competition publication gate.

**Why:** the user selected multi-judge scoring and official judge assignment to make Poomsae results auditable and production-ready.

**How to apply:** serialize judge-panel changes with score submissions at the database boundary, preserve each judge’s identity and slot, reject incomplete panels, require complete finalized aggregates before results approval, and publish only through the director-signed workflow transition.
