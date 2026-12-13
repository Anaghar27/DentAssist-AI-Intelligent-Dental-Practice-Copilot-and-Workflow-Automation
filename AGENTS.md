# Agent instructions: DentAssist AI

Read this before changing the repository. These rules apply to all coding agents (Codex,
Claude Code and others).

## Project boundaries

- Synthetic-data portfolio demo for a single fictional dental practice. Never add real patient
  data, real people or real identifiers. Patient codes must match `DEMO-P###`.
- Never claim HIPAA or any regulatory compliance.
- Work one milestone at a time. **Milestone 1 is implemented.** Do not add AI/LLM providers,
  LangChain/RAG, S3/object storage, insurance processing, review/approval operations, the education
  portal, CI/CD or deployment unless the active milestone says so.
- Do not commit, push, publish, create cloud resources or incur costs without explicit approval.
- Never run destructive commands (`db reset`, data deletion) against hosted Supabase projects.

## Toolchain

- Node.js 24.24.0 (`.nvmrc`), npm with the single `package-lock.json`. Use `npm ci`. Exact versions only
  (`.npmrc` has `save-exact=true`).
- **Nuxt 4.7.1 is pinned** following the approved security upgrade. Preserve the root app layout
  and obtain explicit approval for any future major framework upgrade. See `docs/decisions/0001-nuxt-3-pin.md`.
- `h3@1.15.11` is a direct dependency to keep Nitro's h3 v1 hoisted (an eslint tool pulls h3 v2).
  Do not remove it.
- `typescript` stays on 5.9.x (vue-tsc does not support the native TypeScript 7 compiler).
- Supabase CLI 3.x uses `supabase/config.jsonc` (not `config.toml`).

## Commands

```bash
npm run lint && npm run typecheck && npm test && npm run build
npm run db:start && npm run db:reset && npm run db:seed
npm run test:integration   # real local Supabase + production build
npm run db:test            # pgTAP
npm run check:secrets
```

## Architecture rules

- Layout: Nuxt 4 with the root `srcDir` (`pages/`, `layouts/`, `components/`, `composables/`,
  `middleware/`), Nitro API in `server/api`, shared types/schemas/permissions in `shared/`
  (`#shared/...` alias in app code; relative imports in `server/`).
- API handlers use `defineApiHandler` (`server/utils/errors.ts`): envelope
  `{ success, data | error: { code, message }, requestId }`, `Cache-Control: private, no-store`.
  Throw `ApiError` helpers (`badRequest`, `unauthenticated`, `forbidden`, `notFound`); never return
  DB errors or stack traces.
- Authenticate with `requireStaff(event)` (`server/utils/auth.ts`). It verifies the session and
  loads the **active** profile with the **user-scoped** client. Query data only through that
  client, so RLS applies.
- Validate input with Zod schemas in `shared/schemas/`. Authenticate before validating.
- `shared/permissions.ts` drives UI and quick server checks; PostgreSQL RLS is the enforcement
  layer. Change both together and update tests.

## Database rules

- Additive, ordered migrations in `supabase/migrations/` (`YYYYMMDDHHMMSS_name.sql`). Never edit an
  applied migration; add a new one.
- Every new table: enable RLS, add explicit grants (default privileges revoke anon/authenticated),
  add policies, and add pgTAP + integration tests with **positive controls**.
- Roles come only from `public.profiles`. Never read roles from JWT/user metadata.
- `SECURITY DEFINER` functions: `private` schema, `set search_path = ''`, fully qualified names,
  restricted `EXECUTE`.
- Regenerate types after schema changes: `npm run db:types`.

## Secrets

- The application never uses a privileged Supabase key. Do not set `NUXT_SUPABASE_SECRET_KEY`,
  `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SERVICE_KEY` in the app environment
  (`@nuxtjs/supabase` would pick them up).
- Scripts and tests read the LOCAL secret key at runtime from `supabase status` and refuse
  non-loopback URLs (`scripts/lib/local-supabase.ts`).
- `.env` is gitignored. `.env.example` contains placeholders only.

## Testing honesty

- Unit tests of `shared/permissions.ts` are not evidence of authorization. Authorization evidence
  comes only from `tests/integration/*` (real JWTs) and pgTAP.
- Record actual command output. Missing Docker or credentials means a check is BLOCKED, not passed.
