# TKD365 pro

French-language taekwondo federation platform: competitions (Kyorugi, Poomsae, Casse), brackets, live scoring, belt exams, licences, payments, and role-based dashboards for federations, leagues, clubs, coaches, referees and athletes.

## Run & Operate

- `artifacts/tkd365pro: web` — Vite dev server for the web app (preview path `/`)
- `artifacts/api-server: API Server` — Express server for `/api/*` (the ported Next.js API routes)
- `pnpm --filter @workspace/tkd365pro run typecheck` — typechecks the integration layer only (see Gotchas)
- `pnpm --filter @workspace/tkd365pro run typecheck:all` — full typecheck of the ported pages (~1200 pre-existing errors, ~2 min)
- `pnpm --filter @workspace/api-server run typecheck`
- `pnpm --filter @workspace/scripts run test:media-library` — media library browser tests (needs system Chromium; uses an in-memory Storage fake, no real Supabase)
- Env (shared): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (browser), `SUPABASE_URL`, `SUPABASE_ANON_KEY` (server), `FROM_EMAIL`, `ADMIN_EMAIL`
- Optional env: `VITE_GA_MEASUREMENT_ID`, `VITE_SITE_URL`, `SITE_URL` (absolute links in emails; defaults to the request origin)
- API hardening: `CORS_ORIGINS` (comma-separated production origins; `SITE_URL`/`VITE_SITE_URL` are also accepted), `JSON_BODY_LIMIT` and `FORM_BODY_LIMIT` (default `1mb`)
- Rate limiting ciblé en mémoire : authentification (10/15 min), vérification (5/15 min), e-mails (20/15 min), webhook PSS (120/min), saisie de scores (300/min) et mutations de compétition (60/min). Les lectures normales ne sont pas limitées ; en déploiement multi-instance, remplacer le stockage mémoire par un store partagé.
- Validation stricte des entrées : les résultats de bracket utilisent une union par discipline avec champs inconnus rejetés et bornes métier conservées ; les transitions workflow exigent un UUID de compétition, une phase valide, des notes limitées à 2 000 caractères et un booléen `force` ; le webhook PSS et l’archivage des conflits rejettent les champs top-level inconnus. `target_step` reste accepté comme alias legacy de `target_phase`, et `api_key` PSS est uniquement un champ de transport non persistant.
- Secrets used by API routes: `RESEND_API_KEY`, `CRON_SECRET`, `PSS_WEBHOOK_API_KEY`

## Stack

- Web: React 19 + Vite 7 + wouter + Tailwind CSS v4
- API: Express 5 (esbuild bundle)
- Data/auth: external Supabase project (Postgres + Supabase Auth); no Replit database is used
- Email: Resend; no paid generative AI provider is called by the application.

## Where things live

- `artifacts/tkd365pro/src/app/**/page.tsx` — one route per folder (Next.js app-router layout kept); `App.tsx` builds routes from them with `import.meta.glob`
- `artifacts/tkd365pro/src/lib/next-compat/` — local replacements for `next/link`, `next/navigation`, `next/image`, `next/script`, `next/dynamic`
- `artifacts/tkd365pro/src/lib/routeAccess.ts` + `components/RouteGuard.tsx` — port of the original Next.js middleware (protected routes, email/profile gates, role restrictions)
- `artifacts/tkd365pro/src/index.css` — theme (orange primary, green secondary, navy palette, Plus Jakarta Sans) ported from the v3 tailwind config
- `artifacts/api-server/src/legacy/routes/**/route.ts` — original Next.js API handlers, unchanged apart from imports; `legacy/routeTable.ts` registers them, `legacy/router.ts` adapts Express ⇄ web Request/Response
- `.migration-backup/` — the original imported Next.js project (reference only)
- `supabase/fixes/*.sql` — database corrections to run by hand in the Supabase SQL editor (the app only has the anon key)

## Architecture decisions

- Ported route handlers run through a small `NextRequest`/`NextResponse` shim instead of being rewritten, so behaviour stays identical to the original.
- Server-side Supabase client reads the user's session from request cookies or the `x-sb-token` header (the browser client patches `fetch` to send it); context is passed via AsyncLocalStorage.
- Middleware became a client-side guard; it runs on every location change and caches only completed profiles.
- Paid AI chat completion was retired; the local competition planning assistant remains available without an AI provider or credits. Manual registration and document uploads remain available; see `docs/paid-ai-removal.md`. The migration backup is historical only and must not be deployed.
- Service worker (`public/sw.js`) registers only in production builds.

## Gotchas

- When adding a new API route, add it to `api-server/src/legacy/routeTable.ts` (esbuild needs static imports).
- Ported pages and API routes keep their original loose typing (`@ts-nocheck` on API routes, page code excluded from the default typecheck) because the original built with `ignoreBuildErrors`.
- Protected-route matching is prefix-based (as in the original), so e.g. `/events-publics` and `/federation-landing` require login.
- `/` redirects to `/home-dashboard` (from the original `next.config` redirect).

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
