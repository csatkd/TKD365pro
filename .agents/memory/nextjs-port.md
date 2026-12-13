---
name: Next.js → Vite port approach
description: How the imported Next.js TKD365 app was ported and why; check before touching routing, API routes, or typecheck config.
---
- Next.js imports were redirected to local compat modules rather than rewriting 400+ pages; keep new code using wouter or the compat modules, never re-add the `next` package.
  **Why:** minimal diff over a huge ported codebase; parity was the priority.
  **How to apply:** new pages go in `src/app/<route>/page.tsx` and are picked up automatically.
- The full web typecheck OOMs at the default Node heap and has ~1200 pre-existing errors from the original app; the default typecheck is scoped on purpose.
  **Why:** the original app built with ignoreBuildErrors; root `pnpm run typecheck` must stay green.
- The Supabase `competitions` query on the login screen returns 400 (`comp_status` enum has no `open`/`live`/`ongoing`) — pre-existing in the original app, not a port bug.
