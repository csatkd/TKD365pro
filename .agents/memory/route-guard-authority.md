---
name: Route guard authority
description: Trust boundaries for client route guards and public page handling.
---

Treat Supabase `user_metadata` as user-editable, not as authority for role checks. Resolve client route roles and active status from `user_profiles`, and fail closed when a protected route has no profile. A route guard only controls client rendering; API policies and Supabase RLS remain decisive for data access.

**Why:** Users can edit their own auth metadata, and direct page navigation can bypass UI affordances. Role changes must not widen access to protected data.

**How to apply:** Use database-backed profile data for client route decisions, keep public routes explicitly allowlisted, and independently verify API and RLS policies.
