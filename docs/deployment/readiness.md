# Deployment readiness

## Revised active release

Only the existing `dentassist-demo` Vercel Hobby and Supabase Free projects are in the active release. The complete application with real Amazon S3 and OpenAI stays independently demonstrable on local Supabase. Preserve the initialized and protected `dentassist-staff` projects and their verification evidence.

The candidate adds a closed-by-default demo migration, isolated OpenAI configuration, database spend reservations, a separate public live embedding space, an operator-reviewed education library and a SHA-gated GitHub staging workflow. Batch 1's 492-check baseline remains accepted. The accepted local baseline passed 512 checks. The protected-candidate audit passed 521 checks, both production builds and stack teardown. [Candidate audit evidence](../milestones/07.md#protected-candidate-audit). Hosted readiness remains blocked pending the exact reviewed SHA, the forward migration and runtime authorization, live spending and embedding approval, the protected verification window and public promotion approval.

The active [single-website ledger](single-website-ledger.md), [runtime matrix](environment-matrix.md) and [release runbook](release-runbook.md) supersede the two-target proposals below. The original hosted S3 and OIDC requirements remain blocked and outside this release.


**Public release · BLOCKED.** Milestone 7 preflight confirmed the accepted M6 Git baseline. Owner-created accounts and Supabase targets are recorded. C0 is approved with hosted AWS excluded. Both Vercel projects are configured with All Deployments protection. The Turnstile widget exists, and the owner accepted the verified C1 database foundation on both Supabase projects. The owner approved the realistic fixture preview and the scoped [writer, staff Auth, patient and corpus initialization](hosted-verification.md#execution-results) completed. Both projects have verified restricted writers and disabled paid inference. The approved demo-only fixture migration passed hosted verification. Staff kept 13 migrations and demo has 14. Public admission remains off and a compatible protected candidate requires separate deployment approval. Protected application deployment and end-to-end hosted verification are pending. Infrastructure is limited to $0/month and $0 one-time. Hosted AWS is excluded from C0 because the verified managed Free project blocks custom OIDC provider creation. See the [M7 evidence and release gates](../milestones/07.md), [environment inventory](environment-matrix.md) and [cost plan](cost-plan.md).

## Milestone 4.1 historical assessment

The topology descriptions below are historical. The active release configuration is in the environment inventory.

Assessment date: December 12, 2026. The working tree included the accepted Milestone 4 changes
on top of `ab0cbe0` and the `v0.3.0` tag. Verification used Node 24.24.0, npm 11.21.3,
Nuxt 4.7.1, Nitro 2.14.0, Supabase CLI 3.6.0, and synthetic test data. The existing database and
S3 documents were outside the test boundary.

## Milestone 4.1 baseline dependency audit

| Finding | Installed path below Nuxt 4.7.1 and Nitro 2.14.0 | Upstream and compatibility evidence |
| --- | --- | --- |
| High · `tar@7.5.24` | `@vercel/nft@1.11.22 → @mapbox/node-pre-gyp@2.0.3 → tar` | The registry reports `tar@8.1.8` as latest. The captured audit flags releases through 8.0.1. Stable `node-pre-gyp@2.0.3` and `2.0.4-pre.0` both declare `tar@^7.4.0`. The highest compatible release returned was 7.5.24. |
| Moderate · `minimatch@10.2.6` | `archiver@8.0.0 → readdir-glob@3.0.0 → minimatch` | `minimatch@11.0.13` is current and above both affected ranges in the capture. `readdir-glob@3.0.0` declares `minimatch@^10.2.6`, whose only matching release was 10.2.6. `readdir-glob@4.0.0` declares `minimatch@^11.0.1`; `archiver@8.0.0` still declares `readdir-glob@^3.0.0`. |
| Eight inherited moderate entries | `nuxt`, `@nuxt/nitro-server`, `@nuxt/nitro-v3-server`, `@nuxt/vite-builder`, `@nuxt/vite-server`, `nitropack`, `archiver`, `readdir-glob` | The audit traces these entries to affected children. npm proposes downgrading Nuxt to 4.6.3 for this chain. The approved 4.7.1 pin stays in place. |

The fresh full audit, production audit, and an audit after
`npm update tar minimatch --package-lock-only --ignore-scripts` in a disposable lockfile copy
each reported **10 entries · 1 high, 9 moderate**. The trial only updated the already-clean
`minimatch@11.0.12` copy to 11.0.13. No compatible fix reached either affected node.
The repository manifest and lockfile remain at their existing pins. The first practical
remediation path is an upstream release of the parent packages that permits patched children,
or a compatible upstream change that removes those children. A maintained, independently
reviewed replacement or backport is a separate owner decision if upstream cannot deliver.
Check npm's advisories on the resulting real install before accepting any candidate.
[Nitro package](https://www.npmjs.com/package/nitropack) ·
[Vercel node-file-trace package](https://www.npmjs.com/package/@vercel/nft) ·
[Node pre-gyp releases](https://github.com/mapbox/node-pre-gyp/releases) ·
[Readdir-glob releases](https://www.npmjs.com/package/readdir-glob) ·
[Minimatch advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4) ·
[tar advisory covering versions through 8.0.1](https://github.com/advisories/GHSA-7c32-79xj-j3jp)

`npm ls tar minimatch --all --omit=dev` still finds both affected installed dependencies.
The Node server and Vercel Node artifact contained neither package in their traced
`node_modules` directories. A targeted scan for the associated package and implementation
identifiers in generated server chunks returned no hits. This is artifact inspection, not
proof of all runtime reachability. Nitro includes these dependency chains in its build and
tracing toolchain. Keep install and build runners isolated from production credentials, run
the full audit on every release candidate, use the exact lockfile, and review the npm
install-script allowlist warnings for `esbuild@0.28.2` and `fsevents@2.3.3` before enabling
a production build runner.

## Repository assessment

Reviewed API handlers and middleware, app routes and inputs, Supabase policies, writer
functions, review transactions, both storage and AI adapters, PDF limits, environment and
secret tooling, package scripts, and repository deployment configuration.

| Area | Local result and release implication |
| --- | --- |
| Access control, IDOR and administrative privileges | **PASS within one practice.** API authentication requires an active database profile. Category authorization is backed by PostgreSQL RLS, protected writers and the review transaction. Real JWT tests cover hidden records, private storage coordinates, disallowed mutations and the audit-only administrator view. **PASS for local visitor isolation.** Demo identities are separate from staff and the database scopes their reads and writes to the visitor. Hosted verification remains a release gate. |
| Authentication and sessions | **PASS locally.** Local public sign-up is disabled. Sessions use PKCE and SameSite Lax, with Secure cookies in production. Active-profile checks deny a deactivated identity even with an unexpired JWT. **BLOCKED** for hosted Auth settings and visitor expiry. Current staff SSR uses a browser Supabase client and an eight-hour cookie. The public flow needs short absolute expiry and database enforcement on every path. |
| Validation and SQL injection | **PASS in reviewed paths.** Validated UUIDs, bounded Zod inputs and exact checks for source and review payloads. Database writes use bound arguments and fixed operation names. Existing SECURITY DEFINER functions check the role and use an empty search path. Production role grants and pooler setup still need remote verification. |
| XSS and CSRF | **PASS local controls.** Reviewed UI renders untrusted values with Vue text bindings. PDF extraction disables PDF.js scripting-related options, and source downloads are attachments. Browser mutations now enforce same-origin Origin and Fetch Metadata where supplied. A restrictive production CSP remains a hardening task after Nuxt hydration, Supabase, bot challenge and download routes are tested. |
| Private responses and diagnostic data | **PASS locally.** Private SSR pages and API responses use `private, no-store`. Global referrer policy is `no-referrer`. Unexpected API diagnostics emit a request ID, safe status and application error code. They omit paths that may hold bearer capabilities, provider errors, request data and signed URLs. Protect Vercel, AWS and Supabase telemetry separately. |
| Uploads, versioned sources and presigned URLs | **PASS with local mocks and AWS SDK presigning.** TXT and PDF now sign the exact byte length, MIME, checksum, SSE-S3 and `If-None-Match: *`. A successful PUT cannot create extra versions on replay while the key exists. Completion retains its idempotent result. Existing bound versions are preserved and served with version-specific GET URLs. Production CORS and live TXT regression are **BLOCKED** pending authorized AWS verification. |
| IAM and secret boundaries | **PASS for repository controls.** The app uses a publishable Supabase key and a separate restricted writer connection. AWS local profiles and Vercel CLI state are ignored. Repository and bundle secret scans passed. **BLOCKED** for actual hosted grants, S3 bucket policy, OIDC trust, runtime env and secrets, access logging and credential rotation. |
| Prompt injection | **PASS for existing local controls and fixture checks.** OpenAI is the sole provider. Transcript or PDF text is passed as data to a schema-constrained provider without tools. Evidence checks and required human review remain in place. Source text and edits can still be misleading. Public demo inputs must come from the server-controlled synthetic catalog. |
| AI abuse and resource consumption | **PASS for shared local controls.** Authenticated reserve, completion, download, source parsing and generation consume database-backed quota. Paid attempts, including retries, share minute and UTC-day budgets across clinical and insurance. Admission fails closed if quota persistence is unavailable. The operator DB switch blocks new paid attempts across instances. Infrastructure-level floods, per-visitor enrollment limits, protected cleanup and spend verification remain release gates. |

### Remediation now in the working tree

- `20261212000600_resource_quotas.sql` adds two private tables with RLS and no ordinary table
  grants, plus a narrowly granted, parameterized quota operation on the existing writer. The
  database rechecks the active profile and category. The application and per-actor increments
  are atomic. Existing records and Storage versions are preserved. Apply this migration before
  starting the updated application in any new environment.
- Fixed-window quotas give each actor 30 reservations, 40 pending completions, and 120 download
  URL requests per category per minute. Insurance parsed-source requests are capped at 50 per
  actor per minute. Clinical generation allows 35 per actor per minute and insurance allows 20.
  Each category/operation is capped at 240 requests per minute application-wide. The limits
  apply to admission, so replays and invalid attempts that reach the quota may consume a slot.
- OpenAI admission allows 12 attempts per minute and 100 per UTC day application-wide,
  and 24 per actor per UTC day across both categories. These are count limits, with up to two
  attempts on transient provider failure and existing bounded inputs, outputs and deadlines.
  The runtime flag `NUXT_INFERENCE_DISABLED=true` rejects live generation early and leaves
  mock generation available. The owner-only private switch is checked before each paid attempt,
  including retries. It does not cancel requests already admitted.
- Both storage adapters require once-per-key writes, and the API enforces same-origin
  browser mutations and private HTML caching. Sanitized logging excludes request paths.
- `vercel.json` disables Git-triggered deployments for all branches. It has no deploy command or
  webhook. This is a repository setting. A remote project, installed Git integration, existing
  deploy hooks, Actions secrets and repository protections could not be inspected from this
  checkout. No GitHub Actions workflow, Vercel local project binding, tracked deploy hook, or
  configured active Git hook was present in the repository inventory. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

## Isolated public demo design

The public demo uses its own Supabase and Vercel projects and serves fictional fixtures exclusively. Mock storage and mock inference run without AWS or OpenAI credentials.

| Capability | Required design and verification |
| --- | --- |
| Temporary sessions and bot protection | The browser submits a Turnstile challenge to Supabase anonymous Auth. Then a same-origin endpoint provisions the workspace with the existing narrow database writer after JWT verification. In hosted staging, verify the Auth challenge requirement, allowed hostname, expiry and replay rejection. Anonymous Auth requires enabling the instance signup gate. On the separate demo project disable non-anonymous providers, manual identity linking and shared staff accounts. |
| Workspace isolation | The verified anonymous user ID identifies one 30-minute workspace. SQL derives membership and expiry from server-owned session rows. Patient ownership and the existing patient/source/workflow foreign keys scope documents, workflows, results, history and runs. Scope RLS, every privileged function, queue, counts, protected document metadata, source writer, and storage lookup to it. Use the same boundary in direct PostgREST requests. Never use a browser-provided workspace ID alone. |
| Role-specific access | Offer assistant creation and read access, dentist clinical review, and admin-staff insurance review. A workspace-scoped demo practice administrator can show that workspace's audit and insurance workflows only. The selected role stays fixed for a workspace. Visitors can end that session and start a new workspace with another role. Clinical and insurance approval permissions remain separate. Never expose reusable staff credentials, unrestricted administrator tokens or global audit access. |
| Synthetic workflows | The supported TXT and PDF fixtures are packaged in the server artifact and checked against pinned SHA-256 and size. The demo records a verified version binding and uses the normal mocked generation and review pipeline. Fixture download is authenticated, with no cloud object or bearer URL. Use prevalidated synthetic correction and comment choices to demonstrate editing, approval, rejection and revision. Server controls patient codes, inputs, file keys and permitted fixtures. Disable arbitrary uploads and public free-form identifiers in the shared environment. |
| Per-visitor quotas | Every workspace has one fixed actor. PostgreSQL caps enrollment at 30 active workspaces, allows two new drafts per category and shares the prior request quotas across app instances. The demo invokes only mock providers. New sessions require fresh Auth enrollment. Add global enrollment, storage bytes, concurrency and paid attempt limits. Fail closed if budget lookup, bot verification or session membership is unavailable. |
| Expiry and cleanup | RLS and the writer check a 30-minute absolute session expiry. Every fixture download requires the active session. The owner-only cleanup function removes marked demo workspaces in batches of ten beginning an hour after expiry. It respects FK order and scopes deletion of append-only history to that expired demo. A hosted scheduler and cleanup of abandoned anonymous sign-ins remain operational requirements. |
| Demo smoke gate | With two newly issued visitor sessions, prove even the demo administrator cannot read, count, alter, sign or download the other workspace's result or source. Verify expiry with an already-issued JWT, bot replay, role switching, budget exhaustion, recovery, audited cleanup and the inference kill switch. Then test both complete workflows, including approved snapshot provenance. |

Supabase Auth expiry or logout alone does not revoke access JWTs already in the browser. Use
database membership expiry and role checks on the Data API and protected writers. [Supabase user sessions](https://supabase.com/docs/guides/auth/sessions)

## Production infrastructure and configuration

| Boundary | Required production change |
| --- | --- |
| Vercel Node runtime | Use the verified Nitro `vercel` preset and Node 24.x, with the same validated build inputs. The local Build Output API artifact declares `nodejs24.x` and contains the `unpdf` worker module. Vercel selects the runtime patch. Build with the pinned Node patch on controlled CI and prove engine compatibility before release. Choose a region close to Supabase and S3 and test cold starts, concurrent requests, PDF workers and real function duration. Direct browser-to-S3 PUT/GET avoids Vercel's 4.5 MB function request/response limit for 5 MiB PDFs. |
| Hosted Supabase and migrations | Reuse two separate Free projects for staff and demo. Verify protected production-environment candidates on each target. Set exact Auth site and redirect URLs, disable open registrations, and restrict transport and keys. Apply reviewed additive migrations through a dedicated migration identity, with backup/checkpoint, dry-run in staging, version alignment and security smoke tests before application promotion. Keep the demo fixtures in a dedicated provisioning path. |
| PostgreSQL writer and pooling | Provision a LOGIN only for `dentassist_clinical_writer` grants. The writer accepts the restricted dotted username only on Supavisor transaction port 6543 and requires verified TLS. Pool size is two per process for this mode. Verify the hosted CA, project reference, database-role timeout settings and maximum pool connections in staging. Use parameterized unnamed statements and single-statement transactions for the writer. Test credentials, timeouts, concurrency, quota and rollback on the real pooled endpoint. Use a separate migration connection. |
| S3 bucket and OIDC | Use one dedicated staff bucket only after charge-free AWS and OIDC checks pass. The public demo has no S3 bucket or AWS role. Require versioning, SSE-S3, Block Public Access, bucket-owner-enforced ownership and TLS. Both hosted storage paths use the official pinned Vercel AWS OIDC credential provider. Local development retains the AWS profile behavior. Confirm the role ARN and audience, then test STS federation from protected staging. Match audience, team/project and production environment exactly in IAM trust. Grant only `s3:GetBucketVersioning` for that bucket, and `s3:PutObject`, `s3:GetObject` and `s3:GetObjectVersion` for the scoped staff fixture prefix. Grant cleanup permissions to a separate identity. |
| Browser S3 CORS | Allow exact approved HTTPS origins and required methods. Validate a real mobile browser preflight and signed TXT/PDF PUT with content type, checksum, SSE, and `If-None-Match`, followed by the checked version-specific GET. Cookies and the Vercel session stay on the application origin. Confirm public direct GET and cross-prefix signatures are denied. |
| Server runtime secrets | Production holds a database writer DSN, OpenAI project key and OIDC role reference in restricted runtime env. The only Supabase values exposed to browser bundles are its project URL and publishable key. Set canonical `NUXT_TRUSTED_WEB_ORIGIN`, private storage mode and region/bucket/prefix. Keep provider passwords and long-lived cloud secrets out of repository, build logs, preview and public artifacts. |
| Dedicated OpenAI project and costs | Restrict model access and key scopes to required API operations. Open production with fixture-backed mock mode and the live switch off. For authorized live use, choose project rate limits and spend alerts, enable enforceable project or key limits where supported, and verify they are active. Billing enforcement can lag. Use the app's bounded attempts, per-workspace caps and kill switch as the immediate controls. |
| Persistent quotas and edge protection | PostgreSQL already shares authenticated counters across app processes. Keep it authoritative for paid attempts, with a denied/fail-closed response under exhaustion or outage. Add persistent workspace and enrollment counters, Vercel edge bot/rate protection, CDN bypass for authenticated content, distributed storage/workload gauges, and operational alerting. Budget unit counts and estimated dollars separately. |

[Vercel Node runtimes](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) ·
[Vercel Function limits](https://vercel.com/docs/functions/limitations) ·
[Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) ·
[Vercel OIDC for AWS](https://vercel.com/docs/oidc/aws) ·
[OpenAI project limits and key controls](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)

## CI and publication checklist

1. **PR and protected-branch verification.** Run reproducible `npm ci`, full and production npm
   audits, secret/Git-history scanning, lint, typecheck and unit tests in a read-only CI job.
   Pin reviewed Actions by SHA. Fork PR jobs receive no production secrets. Require branch
   checks and review for the protected production branch.
2. **Database, server and browser verification.** Create an isolated local Supabase stack per job,
   apply all migrations, generate and compare types, build production, run integration tests with
   real JWTs, pgTAP, and Chromium. Run synthetic evaluations and scan the actual built client.
   Build the Vercel artifact, inspect its runtime/worker and bundled dependencies, and record
   provenance with its commit and digest. Treat audit or test failures as release failures.
3. **Protected staging.** Confirm the remote Vercel Git integration cannot auto-build or serve a
   push, remove or revoke any deploy hooks or stale deploy tokens, and verify production credentials
   are available only after approval. Manually deploy the reviewed artifact to protected staging.
   Smoke-test TLS and canonical origin, private cache, real Supabase JWT roles and expiry, the
   restricted DB pooler, direct S3 CORS/versions, malicious input rejection in synthetic tests,
   concurrent budgets, and both workflows.
4. **Explicit production approval.** Verify release gates and obtain owner approval on the exact
   commit and artifact. Use manual staged promotion and restrict deployment credentials to a
   protected environment with independent approval and no self-approval, where the repo plan
   supports it. Use owner-operated manual promotion if that protection is unavailable. Check that
   a push without approval creates no production deployment. Record the resulting public URL and
   acceptance evidence before marking the portfolio complete.
5. **Post-release smoke and rollback.** Monitor availability, 4xx/5xx and 429 rates, DB pool usage,
   Auth and bot failures, workspace counts and expiry, S3 verification/cleanup failures,
   inference attempts/token usage and spend. Keep diagnostic data free of payloads and signed URLs.
   In an incident, a database operator can run
   `update private.inference_control set enabled = false where singleton;` on the approved
   target to stop new paid attempts. Switch the protected
   environment to mock mode or disable enrollment, and revoke the affected credential as needed.
   Restore a prior reviewed Vercel deployment only when it remains compatible with the hardened
   database, storage policy and app safeguards. If it would bypass the controls, keep the site
   protected and apply a forward fix. Preserve verified versions and decision history.

[GitHub protected environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) ·
[Vercel staged promotion and rollback](https://vercel.com/docs/deployments/promoting-a-deployment)

## Evidence and acceptance

The isolated CLI project `dentassist-ai-m41-disposable` used API port 56321 and database port
56322. Commands used a temporary `supabase` wrapper on `PATH` pointing at that project. The
app used local Supabase, a restricted writer and deterministic mock providers. The disabled-live
smoke process selected OpenAI mode with the kill switch active and no key.

| Command | Evidence |
| --- | --- |
| `npm audit --json`, `npm audit --omit=dev --json` | FAIL · 10 affected entries, 1 high and 9 moderate |
| `npm update tar minimatch --package-lock-only --ignore-scripts` then `npm audit --json` | FAIL to remediate · same 10 entries in disposable copy |
| `npm ci` | PASS · 822 packages installed in clean copy and Nuxt prepare succeeded |
| `npm run lint`, `npm run typecheck`, `npm run build` | PASS |
| `npm test` | PASS · 112/112 |
| `supabase db reset --local` | PASS · six migrations applied at port 56322, disposable stack |
| `npm run db:test` | PASS · 121/121, including 13 resource-quota and kill-switch assertions |
| `npm run test:integration` | PASS · 130/130, including cross-origin rejection, private SSR, kill switch and a shared quota across two processes |
| `npm run test:e2e` | PASS · 18/18 Chromium scenarios |
| `npm run eval:clinical`, `npm run eval:insurance` | PASS · 10/10 clinical fixtures, 15/15 insurance fixtures, 420 field comparisons, 90/90 evidence checks and 7/7 negative cases |
| `npm run check:secrets`, `git diff --check` | PASS |
| `NITRO_PRESET=vercel npm run build` | PASS · local Vercel artifact reports `nodejs24.x` and contains the traced PDF extraction module |
| `node --input-type=module` loopback smoke of the artifact's default handler | PASS · health returned 200, anonymous workflow read returned 401, login and workflow responses carried private cache headers, login carried no-referrer |

For local M1–M4 coverage, see the [foundation](../milestones/01.md), [clinical](../milestones/02.md),
[insurance](../milestones/03.md) and [review](../milestones/04.md) handoffs and the reruns above.
M2-A9's verified-version invariant still holds. M4.1 replaces the earlier successful replacement
PUT with a precondition failure while retaining the exact original bytes. M2 and M3 live first-party
cloud checks remain historical. Retesting their live-only acceptance evidence, especially the new
TXT CORS and conditional PUT, is **BLOCKED** pending approval for isolated production-like resources
and external calls.

### Public release gates and remaining work

| Requirement | Status | Work required |
| --- | --- | --- |
| Full and production dependency audit clear | **PASS** | The reviewed node-pre-gyp backport installs tar 8.1.8. Retire the backport after a compatible upstream release and rerun the gate. |
| Local security and M1–M4 product regression | **PASS** | Keep this suite required for any further changes. Live cloud regressions remain a separate gate. |
| Public sessions, scoped roles, and per-visitor isolation | **PASS locally** | Verify the two-visitor test against protected staging with the approved hosted Auth configuration. |
| Bot protection, fixture-only ingress, session expiry, cleanup | **PASS locally / BLOCKED hosted** | Verify real Turnstile protection and schedule the approved cleanup procedure. Local browser tests use a stub widget. |
| Per-actor/global resource quotas and inference kill switch | **PASS locally** | Migration and tests verify local behavior. Per-workspace quotas and hosted cost/abuse validation remain pre-release work. |
| Local Vercel Node serverless artifact | **PASS** | Hosted cold start, runtime/engine compatibility and real worker execution remain blocked. |
| Hosted Supabase, database migrations, limited writer and pooling | **BLOCKED** | The pooled username form is implemented. Owner approval and protected staging are needed for real Supavisor connection, TLS and role tests. |
| Dedicated private S3, OIDC IAM, production CORS and live storage smoke | **BLOCKED** | The federated credential path is wired. Owner approval and isolated cloud infrastructure are needed to validate AWS trust and CORS. |
| Dedicated OpenAI project, production secrets and enforced live spend protection | **BLOCKED** | Owner approval, isolated project/key settings, rate/model controls, billing limits and mock-first live smoke. |
| Push-triggered Vercel deployment disabled | **PASS in repository** | Remote Git settings, old hooks and deploy credentials remain unverified. |
| CI gates, remote protections and manual promotion | **BLOCKED** | Wire and verify the documented gates and independent owner approval in approved repositories/accounts. Proposed M6 verification and M7 release operations. |
| Production monitoring and rollback rehearsal | **BLOCKED** | Verify alerts, disable-and-recover flow, expiry/cleanup and forward rollback on authorized staging. |
| Public Vercel URL and complete recruiter demo | **BLOCKED** | Satisfy every release gate, obtain owner approval, promote, and record production smoke evidence. Proposed M7. |

Milestone 5 adds local knowledge and education flows. Public launch with these features adds separate
source, tenancy and AI evaluation gates. The M6 and M7 assignments above are proposed
sequencing for the remaining security and release work, subject to the project's milestone plan.

## Release follow-up · demo implementation and package remediation

### Dependency and production adapter changes

- Pin `readdir-glob@4.0.0` under `archiver@8.0.0` only. The upstream readdir-glob release
  moves to minimatch 11. An isolated trial and a repeatable compatibility test exercise the
  actual Archiver ZIP glob traversal with nested files, hidden files and exclusions. Both full
  and production-only audits now report **one high, zero moderate**. Remove the temporary
  scoped pin once a released parent declares the patched dependency and the gate passes.
  [Readdir-glob release](https://github.com/Yqnn/node-readdir-glob/releases/tag/v4.0.0) ·
  [Upstream Archiver dependency PR](https://github.com/archiverjs/node-archiver/pull/872)
- `tar@7.5.24` remains via `@vercel/nft → @mapbox/node-pre-gyp@2.0.3`. The local installed
  parent pipes Node streams to `tar.extract` and passes a callback to `tar.create`. The
  patched tar 8 API replaced those stream and callback contracts. A tar-only major override
  would break the parent. The published stable and prerelease parent still declare tar 7.
  [Tar 8 API migration](https://github.com/isaacs/node-tar/releases/tag/v8.0.0)
- Staff AWS storage on Vercel now requires the pinned `@vercel/oidc-aws-credentials-provider`
  and an explicit role ARN and audience. The writer accepts the restricted dotted Supavisor
  form on transaction port 6543 with `sslmode=verify-full` and a two-connection local pool.
  Local validation and the Vercel build check cover the code paths available here. Hosted
  connection, IAM trust and CORS remain unverified.

### Staged demo setup

1. In a dedicated, owner-approved demo Supabase project, apply the migrations, including
   `20261212000700_isolated_demo.sql`. Verify that the regular staff database and S3 sources
   still use their original environment and credentials.
2. Enable anonymous sign-in and the Auth signup gate needed by it. Disable other enrollment
   providers and manual identity linking for this project, configure Supabase Turnstile
   protection, and restrict the widget to the approved hostname. With a real staging client,
   verify raw anonymous signup rejects missing and reused challenge tokens before opening the
   database switch.
3. Set `NUXT_PUBLIC_DEMO_ENABLED=true`, the public `NUXT_PUBLIC_TURNSTILE_SITE_KEY`, the exact
   `NUXT_TRUSTED_WEB_ORIGIN`, and the demo-only Supabase and restricted writer connection.
   Use mock generation for both categories and leave `NUXT_INFERENCE_DISABLED=true`. The
   application serves pinned fixture bytes without calling OpenAI or S3 in demo mode.
4. An authorized database operator may enable enrollment with
   `update private.demo_control set enabled = true where singleton;`. Setting it to false
   closes demo reads and writes on already-issued sessions. An approved owner-only scheduler
   should invoke `select private.purge_expired_demos();` repeatedly in the demo project.
   The migration limits each sweep to ten expired workspaces and checks ownership before
   deleting history. Schedule a separate purge of aged, abandoned anonymous sign-ins that
   never received a workspace, scoped to the dedicated demo project.
5. Run the preservation and two-visitor smoke tests in protected staging, verify the audit
   and infrastructure gates, and require explicit owner approval to promote. The remaining
   dependency gate and hosted checks must both pass before public promotion.

### Local verification for the demo follow-up

Using a disposable Supabase project at API port 57321 and database port 57322, enabled the
signup and anonymous Auth flags only in that project and opted into demo suites with
`DENTASSIST_TEST_DEMO=1`. The integration suite used real anonymous visitor JWTs and
opened a clinical and insurance draft in different workspaces. It exercised approval,
cross-workspace denial through direct Data API calls and Nitro, canned correction
validation, authenticated fixture download, expiry with an existing JWT, and isolated
purge. The browser suite used a local Turnstile stub. It did not exercise the hosted
Turnstile service or incur provider charges.

| Follow-up command | Observed result |
| --- | --- |
| `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build` | PASS |
| `npm test` | PASS · 114/114, including Archiver compatibility and restricted Supavisor URL validation |
| `supabase db reset --local`, `npm run db:types`, `npm run db:test` | PASS · seven migrations and 131/131 pgTAP checks on the disposable project |
| `DENTASSIST_TEST_DEMO=1 npm run test:integration` | PASS · 131/131 using real local Supabase |
| `DENTASSIST_TEST_DEMO=1 npm run test:e2e` | PASS · 19/19 Chromium checks, including fixture-only public entry |
| `npm run eval:clinical`, `npm run eval:insurance` | PASS · 10 clinical fixtures, 15 insurance fixtures and seven negative PDF cases |
| `npm run check:secrets`, `git diff --check` | PASS |
| `NITRO_PRESET=vercel npm run build` and loopback handler smoke | PASS · Node 24 Vercel artifact, health, anonymous workflow denial and private demo page |
| `npm audit --json`, `npm audit --omit=dev --json` | FAIL · tar only, one high, zero moderate. No tar dependency was traced into either production server artifact. |

## Tar backport and hosted staging smoke

The stable and prerelease node-pre-gyp packages still require tar 7. The local
`2.0.3-dentassist.1` backport adapts the existing stream and callback consumers and pins
`tar@8.1.8`. Nuxt 4.7.1 and its existing NFT pin remain in place. The approach repairs the
incompatibility before changing the tar major. The [vendor documentation](../../vendor/README.md)
covers upstream package integrity, the readable patch and reproducible packaging.

| Check | Status |
| --- | --- |
| Registry archive SHA-512 and binary reproducibility | PASS · `node scripts/verify-node-pre-gyp-backport.mjs /path/to/mapbox-node-pre-gyp-2.0.3.tgz` |
| Clean install and installed tree | PASS · `npm ci` and `npm ls @mapbox/node-pre-gyp tar --all` resolve one backport and tar 8.1.8 |
| Full and production npm audits | PASS · zero findings with `npm audit --json` and `npm audit --omit=dev --json` |
| Hosted staff pooler, AWS OIDC and browser S3 rules | BLOCKED · smoke harness ready, staging connection settings pending |
| Hosted anonymous signup bot protection | BLOCKED · missing-CAPTCHA probe and hosted demo page check ready, staging connection settings pending |
| Public promotion | BLOCKED · protected staging verification and owner-approved promotion pending |

The hosted smoke requires separate protected staff and demo deployments, the demo Auth project,
an ordinary staff session with clinical document permissions, and a staging-only synthetic patient
and bucket. Verify the staff deployment is the candidate under review, its writer is configured
for Supavisor transaction port 6543 with verified TLS, and the Vercel AWS role and trust policy
match the intended project and environment. Run only on an isolated candidate that the owner
has authorized for synthetic requests.

Set these environment variables through the staging operator's secret manager or a gitignored
`.env.staging.local` file. Keep cookie chunks together as one HTTP Cookie header.

```text
DENTASSIST_STAGING_STAFF_ORIGIN
DENTASSIST_STAGING_DEMO_ORIGIN
DENTASSIST_STAGING_DEMO_SUPABASE_ORIGIN
DENTASSIST_STAGING_DEMO_SUPABASE_PUBLISHABLE_KEY
DENTASSIST_STAGING_STAFF_COOKIE
DENTASSIST_STAGING_SYNTHETIC_PATIENT_ID
DENTASSIST_STAGING_BUCKET
DENTASSIST_STAGING_AWS_REGION
DENTASSIST_STAGING_VERCEL_PROTECTION_BYPASS
```

The three origins use HTTPS without paths or trailing slashes. The bypass token is optional
and sent only to the two app origins. Run:

```sh
node --env-file=.env.staging.local scripts/smoke-hosted-staging.mjs
```

With settings already injected into the shell, omit `--env-file`. The harness requires Auth
to reject the missing-CAPTCHA request before any storage operation. It then confirms that
the demo page is enabled and private, the staff role can reserve a synthetic TXT source,
and staging grants a temporary-credential URL for the configured bucket. It checks browser
preflight, uploads the pinned TXT fixture once, checks that S3 rejects a replay, completes
the document, then verifies the exact bytes on versioned download. It makes no inference
calls. Keep the staging fixture record for evidence and use the approved staging lifecycle
policy for retention. The harness verifies the observed HTTP behavior. Separately confirm
the AWS identity in staging audit logs and complete one browser challenge and two-visitor
check before promotion.

### Verification for the tar backport

| Command | Result |
| --- | --- |
| `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build` | PASS |
| `npm test` | PASS · 118/118, including package creation, local and streamed install, mocked S3 install, and staging harness checks |
| `DENTASSIST_TEST_DEMO=1 npm run test:integration` | PASS · 131/131 on disposable Supabase |
| `npm run db:test` | PASS · 131/131 pgTAP assertions |
| `DENTASSIST_TEST_DEMO=1 npm run test:e2e` | PASS · 19/19 Chromium tests |
| `npm run eval:clinical`, `npm run eval:insurance`, `npm run check:secrets` | PASS · 10 clinical fixtures, 15 insurance fixtures and seven negative PDF cases |
| `NITRO_PRESET=vercel npm run build` plus loopback handler smoke | PASS · Node 24 Vercel artifact served health and private demo, and rejected unauthenticated workflow access |
| `npm audit --json`, `npm audit --omit=dev --json` | PASS · zero vulnerabilities in both audits |

## Milestone 5 knowledge and education gates

- **Local corpus and editorial paths.** See the [Milestone 5 final acceptance matrix](../milestones/05-final-verification.md#acceptance-criteria) for mock, real PostgreSQL and browser outcomes. Source revisions and the public projection are migrated before any editorial use.
- **PASS for isolated live OpenAI regression.** The owner-authorized M5-A11 run verified the revised knowledge prompt, public-only education generation, server-resolved citations, the shared quota and database kill switch. Hosted production OpenAI project configuration and spend controls remain blocked pending staging verification.
- **BLOCKED for hosted publication.** Verify anonymous projection grants, expired demo denial, no-store behavior, withdrawal and source retirement against the hosted stack. Review source permissions and the full article before owner-approved public publication. Never prefill deployment with automatically approved generated articles.
- **BLOCKED for public release.** Protected hosted staging, Turnstile, Supavisor, S3 federation and CORS, CI/CD and owner promotion remain release gates. M6 covers further security and evaluation verification. M7 covers hosted rehearsal and promotion.

### Final local Milestone 5 acceptance · December 13, 2026

The clean local run passed 131 unit tests, 162 pgTAP assertions, 135 integration tests, 22 browser scenarios, both production builds, and both dependency audits. The Vercel artifact declared Node 24 and served the expected responses in a loopback smoke. The revised-prompt live regression passed within its authorized budget. All eleven M5 criteria passed. The owner approved M5-A10 with 21/22 original claims (95.45%) and 12/12 held-out claims (100%) fully supported and relevant. M5-A11 passed the revised-prompt live regression. Public promotion remains blocked on hosted verification and owner approval. [Final Milestone 5 verification](../milestones/05-final-verification.md)

- **Milestone 6 · verification and hardening.** Carry forward the minor answer-completeness finding for original claim 8.1, which answered the swallowing question indirectly and included a tooth-decay detail. Add coverage for direct answers as part of broader RAG evaluation. Complete CI gate design and verification, application security expansion, production-like performance and cost measurements, and monitoring readiness.
- **Milestone 7 · staging and release.** Verify Supabase migrations, restricted writer pooling, hosted Auth and Turnstile, private S3 OIDC and CORS, hosted quotas and cleanup, and production secrets and spend controls. Rehearse alerts and rollback, verify remote deployment protection, and obtain owner approval before manually promoting the Vercel build.

### Milestone 6 acceptance and handoff

**M6 is accepted with 12/12 gates passed. Public deployment remains BLOCKED.** The owner approved M6-A5 with 19/21 challenge claims (90.48%) fully supported and relevant, 23/23 on the updated original benchmark, and 10/10 education claims. The 466 passing local checks, both production builds, both dependency audits and approved live OpenAI evidence are preserved. Local Vercel artifact validation, report-only CSP, and mock demo checks were completed on isolated infrastructure. Final handoff approval is required before beginning M7. [Final M6 acceptance report](../milestones/06.md)

## Milestone 7 hosted release checklist

Every item below requires verification on protected staging and documented owner review before production promotion. No hosted infrastructure was provisioned during M6 closure.

| Release requirement | Evidence required in M7 |
| --- | --- |
| Protected staging and Vercel runtime | Authorize dedicated staging resources and credentials. Use the reviewed Node 24 Vercel artifact, validate the canonical HTTPS origin, secure cookies and private caching, and measure cold starts, worker/PDF execution, failures and timeouts. Record the exact revision and artifact digest. |
| Hosted CSP enforcement | Resolve the Nuxt hydration violations observed in report-only mode with a tested nonce/hash strategy. Verify CSP with real Supabase Auth and Turnstile on staging. Enforce the reviewed policy and smoke-test hydration, login, demo signup, navigation and document handling. |
| Hosted Supabase migrations and pooling | Verify backups and rollback or forward-fix rehearsal. Apply reviewed migrations through a dedicated identity, regenerate types, and check hosted RLS, JWT role isolation, corpus immutability, and editorial/public grants. Use the restricted application writer through Supavisor transaction pooling with verified TLS. Test connection caps, timeouts, concurrency, outages and quota atomicity. |
| Auth, Turnstile and demo isolation | Use canonical Auth and redirect settings. Confirm real Turnstile controls, including denial of missing or invalid challenges. Verify synthetic fixtures and fixed questions, per-visitor workspace and role separation, expiry with a still-valid JWT, cross-workspace denial, and protected, bounded cleanup. Keep public demo inference mock-backed. |
| AWS OIDC and private S3 | Verify Vercel OIDC audience and team/project/environment trust against a dedicated least-privilege role and stage-specific bucket/prefix. Confirm private access, versioning, encryption and scoped GET/PUT. Exercise configured S3 CORS in the browser with signed TXT/PDF upload, conditional PUT, version-specific GET, and denial of unsigned or cross-prefix access. Owner approval must cover any live synthetic upload. |
| Runtime secrets, rate limits and cost | Configure server-only credentials and a dedicated OpenAI project, retain only publishable Supabase settings in browser bundles, and verify spend alerts/model limits and the database kill switch. Verify hosted shared budgets, edge rate and bot protection, expiry and cleanup without leaking secrets or freeing other visitors' resources. |
| Monitoring, incident response and rollback | Wire and exercise alerts for latency, failures, 429s, pool pressure, Auth and demo abuse, cleanup and storage failures, token usage and spend. Correlate redacted request IDs. Rehearse kill switch, demo disablement, credential rotation, compatible artifact rollback and DB recovery without deleting protected history. |
| CI and deployment protection | Wire the local gate into GitHub Actions with pinned actions, required review/checks and protected environments. Verify remote branch controls, Vercel Git deployment settings, disabled or protected hooks, and access to deploy credentials. Demonstrate that an unreviewed push cannot publish production. |
| Manual public promotion | With all staging gates verified, obtain owner approval of the exact commit and artifact. Promote manually. Verify the public URL, isolated fixture-only demo, approved-only education projection and withdrawal, monitoring, and rollback plan before marking deployment ready. |

[Production infrastructure and configuration](#production-infrastructure-and-configuration) · [CI and publication checklist](#ci-and-publication-checklist)
