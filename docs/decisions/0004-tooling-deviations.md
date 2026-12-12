# ADR 0004: Tooling choices and deviations from the M1 plan

- Status: Accepted
- Date: 2026-12-12

| Plan | Actual | Reason |
| --- | --- | --- |
| `supabase/config.toml` | `supabase/config.jsonc` | Supabase CLI 3.x generates and reads JSONC |
| `supabase/migrations/0001_foundation.sql` | `20261212000100_foundation_schema.sql`, `20261212000200_foundation_security.sql` | CLI-compatible timestamp names; schema and security separated |
| SQL seed | `scripts/seed-demo-data.ts` (seed.sql disabled) | Staff must be created through the Auth admin API; idempotent upserts |
| TypeScript latest (7.x) | 5.9.3 | TS 7 is the native compiler without the JS API that vue-tsc 3.4 needs |
| ESLint latest (10.x) | 9.39.5 | Broadest compatibility with the `@nuxt/eslint` 1.17 plugin set |
| Playwright optional | Not added to the project | Browser smoke checks were run from a throwaway scratch install; the browser e2e suite is deferred to M6 (`npm run test:e2e` exits 1 with a message) |
| — | `h3@1.15.11` direct dependency | Prevent npm from hoisting h3 v2 over Nitro's h3 v1 |
| — | `tsx` | Runs TypeScript scripts (seed/env/secret scan) |

Local Supabase services not needed in M1 (storage, realtime, edge runtime, analytics) are disabled
in `config.jsonc`.
