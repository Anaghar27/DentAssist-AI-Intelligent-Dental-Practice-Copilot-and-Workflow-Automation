# ADR 0001: Keep Nuxt 3 despite end of life

- Status: Accepted for M1, **flagged as release blocker**
- Date: 2026-12-12

## Context
The Milestone 1 specification requires Nuxt 3 (not 4) and says to flag release blockers rather
than upgrade silently. Official sources (Nuxt 3.x roadmap docs, nuxt/nuxt GitHub discussion
#33918, endoflife.date/nuxt) state that **Nuxt 3 reached end of life on 31 July 2026** and no longer
receives bug or security fixes. The final release is 3.21.11 (2026-08-05). HeroDevs offers paid
extended support.

`npm audit` on 2026-12-12 reports Nuxt 3 advisories fixed only in 4.x, including:
GHSA-96x6-fvhx-49hg (unhandled SSR error message/data exposure), GHSA-vjh5-4x84-xrqp (route rules
skipped for case-variant paths), GHSA-f3x9-2chm-73c8 (`%2F` bypasses route rules on catch-all
routes), GHSA-hf59-9xwc-2g4p (server island prop collision), GHSA-xfq5-w38q-pc2x (islands +
`useHeadSafe`), GHSA-jjm6-p2m9-9w4x (NuxtLink `javascript:` with pages disabled),
GHSA-648h-gw55-m2g7 and GHSA-mjrq-cffv-q4qc (dev server only).

## Decision
Pin `nuxt@3.21.11`, the last 3.x release. Do not upgrade in M1.

## Mitigations in M1
- Security-relevant response headers on APIs are set inside handlers (`defineApiHandler`), not only
  through route rules (mitigates the route-rule bypass advisories for `/api/*`).
- No server islands are used. `pages` is enabled. No private runtime secrets exist (dev-bundle
  exposure has nothing to leak).
- Authorization does not depend on route rules or middleware: it is enforced by PostgreSQL RLS.
- Local, synthetic-data use only.

## Consequences
Before any public deployment (M6), either migrate to Nuxt 4 (recommended) or buy extended support.
This decision must be revisited at the start of M2.
