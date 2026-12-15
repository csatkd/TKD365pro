---
name: Score entry role policy
description: Standing access rule restricting live match score writes to active referees and super-admins
---

Match score entry is reserved exclusively for active `arbitre` accounts and active `is_super_admin` accounts across the UI, API, and Supabase RLS.

**Why:** The user explicitly confirmed that federation and league staff must not enter or alter match scores, while retaining the ability to generate and manage unscored pairings and tatami schedules.

**How to apply:**
- Keep score-table writes and scored pairing updates gated on `can_enter_match_scores()` in Supabase RLS and `score_entry` / `useScoreEntryGuard` in the app.
- Keep unscored pairing creation/scheduling and tatami slot management available to staff (`is_staff_user()`), while allowing score-entry roles to close tatami slots when submitting a match.
