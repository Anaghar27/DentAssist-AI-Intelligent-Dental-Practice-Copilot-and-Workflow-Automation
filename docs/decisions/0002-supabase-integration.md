# ADR 0002: @nuxtjs/supabase with user-scoped server clients

- Status: Accepted
- Date: 2026-12-12

## Decision
Use `@nuxtjs/supabase@2.1.0` (declares Nuxt `>=3.0.0`; built on the official `@supabase/ssr` and
`@supabase/supabase-js`) for cookie-based sessions shared by SSR and the browser.

- `redirect: false`. Route protection is our own `middleware/auth.ts`, which also requires an
  active staff profile via `/api/auth/me`.
- Server code uses `serverSupabaseUser` (`auth.getClaims()`, which verifies the JWT) and
  `serverSupabaseClient` (caller's JWT, so RLS applies). `serverSupabaseServiceRole` is never used.
- The module auto-reads privileged keys from `NUXT_SUPABASE_SECRET_KEY`, `SUPABASE_SECRET_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_SERVICE_KEY`. Those variables are therefore banned from
  the app environment, and scripts obtain the local key from `supabase status` instead.

## Alternatives
- Direct `@supabase/ssr` integration: more code to maintain for the same security properties.
- Bearer tokens instead of cookies: no SSR authentication; tokens exposed to more JS.

## Notes
`@eslint/config-inspector` (via `@nuxt/eslint`) depends on h3 v2, which npm hoisted and Nitro
auto-imports then resolved to, crashing `setResponseHeaders` at runtime. Fixed by declaring
`h3@1.15.11` as a direct dependency.
