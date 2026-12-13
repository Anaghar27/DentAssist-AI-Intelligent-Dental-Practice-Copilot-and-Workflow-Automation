# Security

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
**No write grants or write policies exist for `anon` or `authenticated`.** Practice admin is
not a clinical qualification.

## Controls

| Control | Implementation |
| --- | --- |
| Default deny | RLS on all 12 tables. Table and sequence defaults are revoked for anon/authenticated. Explicitly revoke inherited PUBLIC execution for new functions. |
| Least privilege | anon: nothing. authenticated: SELECT on 9 tables, with column-specific grants for documents |
| No recursive policies | Profile lookups in policies go through `private.current_staff_role()` (SECURITY DEFINER, owner bypasses RLS) |
| SECURITY DEFINER hardening | `private` schema (not exposed by the Data API), `set search_path = ''`, fully qualified names and explicit restricted execution grants |
| Disabled accounts | `is_active = false` immediately removes all row access (RLS checks it on every query); API returns 403; UI signs the session out |
| Role changes | Effective immediately for existing sessions (no role claims in JWTs) |
| Escalation | No UPDATE/INSERT grant on profiles, plus a trigger that blocks role/activation/id changes by anon/authenticated |
| Immutable results / history | Triggers block changes to generated clinical/insurance results and any UPDATE/DELETE on reviews/audit_logs, even for privileged roles |
| User-scoped DB access | Nitro reads through `serverSupabaseClient` (caller JWT). The isolated clinical writer uses its own restricted PostgreSQL login |
| Session cookies | `SameSite=Lax`, `Secure` in production, 8 h max age, PKCE flow |
| Open redirects | `safeRedirectPath` accepts only same-origin absolute paths |
| Safe errors | Generic login error. API envelope without internals. Server logs a one-line summary with no tokens or bodies |
| Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`; APIs `Cache-Control: private, no-store` (set in the handler, not only via route rules) |
| Synthetic data | `patients.is_synthetic` CHECK true; `patient_code` must match `DEMO-P###`; `.test` email domain |

## Secrets

- `.env` (gitignored) holds the public URL, publishable key, local demo password, and restricted local writer URL.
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

## M2 storage and provider boundaries

The API signs by document ID after checking the active clinical role and resolving the resource
through RLS. S3 presigned URLs are bearer credentials. They contain the signed object path and
expire in five minutes. Raw object keys and versions are excluded from staff table grants and API
metadata. Restrict access to application and proxy logs so these URLs are never logged.

The AWS adapter requires S3 versioning and binds all reads and GET signatures to the exact
verified VersionId. Actual length, SHA-256, MIME, and UTF-8 are checked at completion and before
extraction. Each PUT signs the exact reserved length, MIME type, checksum, SSE-S3, and
`If-None-Match: *`. A successful PUT cannot be repeated while that key exists. Completion is
idempotent and preserves the first verified version.

For an authorized live test, an operator must provision a private versioned demo bucket or prefix
with Block Public Access, SSE-S3 and HTTPS-only bucket policy. Restrict CORS to the exact demo
origin with PUT and GET and the returned signed headers, including `If-None-Match` for TXT and PDF. Use a least-privilege server identity
with `s3:GetBucketVersioning` scoped to the bucket and `s3:PutObject`, `s3:GetObject`, and
`s3:GetObjectVersion` scoped to the demo prefix. Use the AWS SDK credential chain and an
authorized account model with OpenAI JSON Schema support. Set the documented `NUXT_*` values
in server runtime configuration and use a restricted database login over verified TLS for any
non-loopback database. Live settings fail closed. Do not enable live modes until authorized.

Use a separately authorized operator cleanup task to identify aged pending/rejected sources and
orphaned object versions. Exclude every verified version referenced in PostgreSQL, including
noncurrent versions. Never apply an unconditional noncurrent-version expiration rule to this
prefix. The current application has a PostgreSQL resource quota. Production cleanup remains a release task.

OpenAI prompts, raw output and transcript bytes are excluded from logs. Draft facts are accepted
only with exact, role-matched evidence from the transcript. A quote alone cannot establish clinical
accuracy. The application preserves missing assessment as null and all drafts require review.

## Insurance PDFs and OpenAI

Administrative staff and practice administrators can reserve and verify synthetic PDFs. The
insurance S3 adapter uses only the configured `dentassist-ai-storage` profile through the shared
AWS configuration files. Insurance version IDs and object keys stay server-side. The insurance PUT signs the exact
reserved size and `If-None-Match: *` alongside the checksum, MIME type, and SSE-S3. The browser
sets Content-Length from the file body. CORS for the approved local origins permits the
conditional header. Completion still verifies the stored bytes and binds the exact version.

PDF text extraction runs in a worker with time, heap, concurrency, page and output limits. It uses
only uploaded bytes. It performs no OCR and handles no document actions or embedded files.
The optional OpenAI insurance adapter sends normalized synthetic text and a strict response
schema to the Responses API with `store: false`. Exact citations and deterministic field checks gate persistence. Missing or ambiguous
values require human review. These extracts cannot establish coverage, eligibility or payment.

Clinical and insurance inference share the server-only `NUXT_OPENAI_API_KEY`. Live use requires
approval and access to a model that supports Structured Outputs. Insurance can have its own
model setting or use the configured clinical model. The [deployment readiness report](deployment/readiness.md)
tracks the remaining dependency and public-demo isolation gates.

## M6 current security checkpoint

The initial foundation notes above describe the historical M1 implementation. Current operation uses Nuxt 4, bounded database-backed budgets, protected review and editorial operations, and an isolated mock public demo. [Current acceptance and results](milestones/06.md)

| Boundary | Review and verification |
| --- | --- |
| Auth and authorization | Active profiles and caller JWTs gate scoped reads. Tests cover direct writes, workspace isolation, expiry, and protected reviewer roles. Demo enrollment is capped at 30 active sessions, lease duration is 30 minutes, and the operator alone can purge eligible expired sessions in batches of ten. |
| API and browser | Cross-origin mutations, private caching, request validation, and safe presentation remain covered. The knowledge body parser reuses the bounded request reader and rejects invalid UTF-8 instead of accepting replacement characters. Structured 5xx and 429 logs contain request ID, an allowlisted category, status, code and duration. Request bodies and raw paths stay out of these records. |
| CSP rollout | `NUXT_CSP_REPORT_ONLY=true` enables a local report-only HTML policy. It allows the configured Supabase origin for connections and the Turnstile origin only in demo mode. It has no external reporting endpoint and includes no blanket unsafe directives. Evaluate Nuxt inline hydration and hosted Turnstile in staging before moving to enforcement. |
| Storage and parser | Storage capability checks still bind MIME, length, checksum, key and version. PDF parsing uses bounded worker execution with page and text limits and keeps malformed and image-only cases outside generation. Real S3 CORS, OIDC and conditional PUT are M7 gates. |
| Inference and editorial integrity | Prompt data remains separate from instructions. Exact quote validation, live/mock vector separation, approved snapshots and atomic audit rules are unchanged. Challenge-set controls target mock answer relevance only. |
| Audit and secrets | The gate scans reachable local Git history for credential signatures, source and build output for credentials, and browser assets for literal staff-only corpus excerpts. Scope excludes external Git refs and hosted secret managers. |

For production monitoring, correlate the request ID with API status and gateway timings. Track 4xx, 5xx, 429, p95 latency, database connections and waiters, demo expiry and cleanup counts, storage failures, provider task outcomes, and token counts and estimated spend where available. Treat the health route as process liveness. It does not establish DB write availability. Alerting thresholds, log retention and hosted operational rollback are M7 work. Keep the database kill switch available independently of deployments. It blocks new paid admissions, while admitted work may finish. Confirm authorization before re-enabling paid inference.
