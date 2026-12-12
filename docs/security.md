# Security (Milestone 1)

Scope: a local, synthetic-data portfolio demo. This document describes controls. It is **not** a
compliance claim (no HIPAA or other regulatory claims are made).

## Authentication vs authorization

- **Authentication** (who you are): Supabase Auth email/password. Public sign-up is disabled
  (`auth.enable_signup = false` in `supabase/config.jsonc`). Staff are provisioned by an
  administrator (the local seed uses the Auth admin API). Minimum password length is 12.
- **Authorization** (what you may do): PostgreSQL grants + RLS evaluated against the caller's JWT
  (`auth.uid()`). The role comes only from `public.profiles.role`. JWT `user_metadata` is
  user-editable and is never consulted (an integration test proves that setting
  `user_metadata.role = practice_admin` grants nothing).

## Role matrix (enforced by RLS)

| Read | Dentist | Assistant | Admin staff | Practice admin |
| --- | --- | --- | --- | --- |
| Patients | ✓ | ✓ | ✓ | ✓ |
| Clinical documents/workflows/notes/reviews/ai_runs | ✓ | ✓ | ✗ | ✓ |
| Insurance documents/workflows/records/reviews | ✗ | ✗ | ✓ | ✓ |
| Audit logs | ✗ | ✗ | ✗ | ✓ |
| Own profile | ✓ | ✓ | ✓ | ✓ (all profiles) |
| Knowledge sources/chunks, education articles | ✗ | ✗ | ✗ | ✗ (default deny until M5) |

Approval rights (clinical: dentist; insurance: admin staff, practice admin) are future design only.
**No write grants or write policies exist for `anon` or `authenticated` in M1.** Practice admin is
not a clinical qualification.

## Controls

| Control | Implementation |
| --- | --- |
| Default deny | RLS on all 12 tables; `alter default privileges` revokes future table/sequence/function privileges from anon/authenticated |
| Least privilege | anon: nothing. authenticated: SELECT on 9 tables only |
| No recursive policies | Profile lookups in policies go through `private.current_staff_role()` (SECURITY DEFINER, owner bypasses RLS) |
| SECURITY DEFINER hardening | `private` schema (not exposed by the Data API), `set search_path = ''`, fully qualified names, no parameters (reads only the caller's row), EXECUTE revoked from PUBLIC/anon |
| Disabled accounts | `is_active = false` immediately removes all row access (RLS checks it on every query); API returns 403; UI signs the session out |
| Role changes | Effective immediately for existing sessions (no role claims in JWTs) |
| Escalation | No UPDATE/INSERT grant on profiles, plus a trigger that blocks role/activation/id changes by anon/authenticated |
| Immutable results / history | Triggers block changes to generated clinical/insurance results and any UPDATE/DELETE on reviews/audit_logs, even for privileged roles |
| User-scoped DB access | Nitro uses `serverSupabaseClient` (publishable key + caller JWT). The app never configures a privileged key |
| Session cookies | `SameSite=Lax`, `Secure` in production, 8 h max age, PKCE flow |
| Open redirects | `safeRedirectPath` accepts only same-origin absolute paths |
| Safe errors | Generic login error. API envelope without internals. Server logs a one-line summary with no tokens or bodies |
| Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`; APIs `Cache-Control: private, no-store` (set in the handler, not only via route rules) |
| Synthetic data | `patients.is_synthetic` CHECK true; `patient_code` must match `DEMO-P###`; `.test` email domain |

## Secrets

- `.env` (gitignored) holds only the public URL, the publishable key and the local demo password.
  `.env.example` has placeholders only.
- **Never** set `NUXT_SUPABASE_SECRET_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or
  `SUPABASE_SERVICE_KEY` in the app environment: `@nuxtjs/supabase` reads them into server runtime
  config automatically.
- The seed script and integration tests obtain the **local** secret key at runtime from
  `supabase status -o json` and refuse non-loopback API URLs (`scripts/lib/local-supabase.ts`).
- `npm run check:secrets` scans repository files and the built `.output/public` bundle for
  `sb_secret_` keys, service-role JWTs, private keys, privileged env assignments, the exact local
  secret key and the demo password.

## Known risks and limitations

1. **Nuxt 3 is end-of-life (2026-07-31)** with open moderate advisories fixed only in Nuxt 4 (see
   [decisions/0001](decisions/0001-nuxt-3-pin.md)). This is a release blocker for any public
   deployment.
2. `npm audit`: 20 findings (19 moderate, 1 high) in Nuxt 3 and build/dev-time transitive
   dependencies (`tar` via `@vercel/nft`, `css-what` via `svgo`, `minimatch`/`glob` via
   eslint/tailwind tooling). None is in code we call at request time except the Nuxt core
   advisories.
3. Access tokens remain valid until expiry after logout (≤ 1 h). Deactivation still takes effect
   immediately through RLS.
4. No rate limiting beyond Supabase Auth's built-in limits, and no CSP header yet (M6 hardening).
5. Local Supabase uses the CLI's well-known demo JWT secret. Never expose the local stack publicly.
