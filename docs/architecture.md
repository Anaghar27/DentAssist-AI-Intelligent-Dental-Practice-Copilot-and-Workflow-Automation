# Architecture

DentAssist AI is a **modular monolith**: one Nuxt 3 application holds the Vue UI and the Nitro
server API. Supabase provides authentication and PostgreSQL. Foundation and clinical documentation
share the same deployable. Future feature modules follow the same architecture.

```
Browser (Vue 3 SPA after SSR hydration)
  │  cookie session (@supabase/ssr format, set by @nuxtjs/supabase)
  ▼
Nuxt 3 / Nitro server  ── server/api/*  (defineApiHandler, requireStaff, Zod)
  │  user-scoped Supabase client (caller's JWT, publishable key)
  ▼
Supabase local stack: GoTrue (Auth) ─ PostgREST ─ PostgreSQL 17 (+ pgvector, RLS)
```

## Nuxt vs Nitro

- **Nuxt** renders pages (SSR plus client hydration), routing, layouts, middleware and
  composables.
- **Nitro** is Nuxt's server engine. Files in `server/api/` become HTTP endpoints. `server/utils/`
  is auto-imported into them.

## Request flow for a protected API call

1. The browser sends the Supabase session cookies.
2. `requireStaff(event)`:
   - `serverSupabaseUser` calls `auth.getClaims()`, which verifies the JWT (signature via JWKS for
     asymmetric keys, or via the Auth server). Failure returns **401**.
   - It reads `public.profiles` with the **user-scoped** client. RLS returns the caller's row only
     when it is active. No active profile returns **403**.
3. The handler validates input (Zod), checks capability (`shared/permissions.ts`) and queries
   through the same user-scoped client, so **PostgreSQL RLS enforces row access**.
4. `defineApiHandler` wraps the result as `{ success: true, data, requestId }` or a safe error
   envelope, with `Cache-Control: private, no-store`.

## Layers of authorization

| Layer | Role | Trust |
| --- | --- | --- |
| `middleware/auth.ts` + role-aware nav | UX only (redirects, hides links) | not trusted |
| Nitro `requireStaff` / `requireCapability` | Fast, explicit API checks | defense in depth |
| PostgreSQL grants + RLS + guard triggers | Authoritative enforcement | **source of truth** |

## Directory map

| Path | Purpose |
| --- | --- |
| `pages/`, `layouts/`, `components/`, `composables/`, `middleware/` | UI |
| `server/api/` | Health, staff identity, patients, clinical documents and notes |
| `server/utils/` | `errors.ts` (envelope), `auth.ts` (session + profile), `permissions.ts`, `patients.ts` |
| `shared/` | Types (incl. generated `database.ts`), Zod schemas, permission matrix, redirect guard |
| `supabase/` | `config.jsonc`, migrations, pgTAP tests |
| `scripts/` | Local-only seed, env writer, secret scanner |
| `tests/unit`, `tests/integration`, `tests/e2e` | Unit, real DB/HTTP, and Chromium tests |

## Session handling

- `@nuxtjs/supabase` stores the session in cookies (`sb-<host>-auth-token`, chunked) so SSR can
  authenticate. Cookies are `SameSite=Lax`, `Secure` in production, with an 8 h max age.
- Logout calls `supabase.auth.signOut()` (global scope). This revokes refresh tokens. **Already
  issued access tokens remain valid until they expire** (`jwt_expiry` = 3600 s), which is standard
  Supabase/JWT behaviour. Deactivation is immediate regardless, because RLS checks
  `profiles.is_active` on every query.
- `/api/auth/me` is the UI's source of truth for identity and role (not client JWT claims).

## Clinical source and draft flow

1. Nitro authenticates the staff member, checks clinical capability and resolves the patient or
   document through the user-scoped client.
2. Upload initiation reserves protected metadata, then the storage adapter issues a capability
   for the generated key. Completion checks actual bytes and binds an immutable object version.
3. Clinical generation atomically claims the caller's key and request hash before storing pasted
   text or invoking the provider. Source bytes are revalidated before extraction.
4. A server-only LangChain or mock provider returns structured output. Nitro validates schema
   and exact source evidence, then stores the draft and run metadata as one database transition
   to pending review.

A dedicated PostgreSQL login can execute the single clinical mutation function in the unexposed
`private` schema. Its actor comes from the verified session. Staff reads continue through user JWTs.
The writer has no service key or direct table privileges. Storage and AI adapters independently
default to local mock mode. Insurance, approval, OCR, RAG, and deployment remain outside M2.
