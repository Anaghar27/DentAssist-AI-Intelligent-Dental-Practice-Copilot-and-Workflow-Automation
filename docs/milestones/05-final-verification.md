# DentAssist AI · Milestone 5 final end-to-end acceptance review

December 13, 2026 · Branch `main` · Baseline commit `6f03408` plus the existing Milestone 4.1 and Milestone 5 working tree changes.

## Executive summary

**Milestone 5 acceptance is complete. All 11 criteria passed.** The owner approved M5-A10 after independently scoring 21/22 original claims (95.45%) and 12/12 held-out claims (100%) as fully supported and relevant. The revised OpenAI prompt passed M5-A11 in its authorized live regression. The clean M1–M5 regression and both production builds passed, and both audits reported zero dependency findings. Final handoff approval is still required before committing, pushing or starting M6. Hosted verification and owner promotion approval remain separate release gates. [Owner scoring worksheet](05-a10-relevance-owner-scoring.md)

No application, schema, dependency, benchmark or corpus code changed during this review. No hosted resources were provisioned, and the owner database and S3 were preserved. Both disposable projects and their volumes were removed with `supabase stop --project-id <disposable-project> --no-backup` after evidence collection. This review produced the report, updated the milestone and deployment handoffs, and retained local evidence.

## Acceptance criteria

| Criterion | Status | Fresh evidence |
| --- | --- | --- |
| M5-A1 · Corpus provenance and ingestion | **PASS** | The manifest and file checksums passed ingestion validation. Ten active sources produced ten distinct chunk checksums. Rerunning ingestion produced zero new revisions and embeddings. pgTAP enforced sealed revisions and managed write boundaries. |
| M5-A2 · Embeddings and retrieval | **PASS** | PostgreSQL 17.12 and pgvector 0.8.2 stored 1,536-dimensional vectors. Exact cosine retrieval, filtering, ranking and wrong-space denial passed against real SQL. A separate live database persisted eight vectors with no mock vectors. |
| M5-A3 · Grounded answers | **PASS** | Authorized browser and HTTP answers displayed resolved citations. Tests rejected altered quotes, forged identifiers and clipped sentences. All 34 benchmark citations and five live citations validated. |
| M5-A4 · Evidence sufficiency | **PASS** | Original 10/10 and held-out 8/8 unsupported cases abstained. The live near-topic question abstained below the 0.50 threshold. Conflicting-evidence and personalized-input controls passed their targeted cases. |
| M5-A5 · Role and audience boundaries | **PASS** | Real JWTs and pgTAP denied raw corpus access, unauthorized direct objects, expired demo reads and global publishing by demo identities. Public-only evaluation excluded both staff-only cases and neither emitted a claim. |
| M5-A6 · Education drafts | **PASS** | Drafts used public-only evidence, retained the immutable generated output through edits and rejected invalid or retired citations. The revised live model generated a draft with the requested mechanism and retained the limited-scope qualification. |
| M5-A7 · Editorial transactions | **PASS** | Dentist approval and practice administrator publication were separately enforced. SQL and integration checks covered stale and concurrent writes, atomic audit rollback and direct-write denial. |
| M5-A8 · Public projection and withdrawal | **PASS** | Chromium verified published content and source references on mobile, a 404 before publication and a 404 after withdrawal. SQL verified immediate hiding when a cited revision retires. |
| M5-A9 · Safe failures and quotas | **PASS** | Integration covered timeout, provider failure, malformed output and an application-wide budget across two processes. The live 429 exhausted-budget and 503 kill-switch checks sent no provider requests. |
| M5-A10 · Retrieval, coverage and independent support | **PASS** | Automated thresholds passed. Independent owner scoring confirmed 21/22 original claims (95.45%) and 12/12 held-out claims (100%), above the unchanged 90% target. Completeness was 19/20 and 12/12 respectively. |
| M5-A11 · Live smoke and revised-prompt regression | **PASS** | The revised prompt passed direct, multi-part, negative and education cases with real retrieval and exact citations. Eight paid calls used 1,801 input and 501 output tokens, with zero paid retries. The prior isolated live smoke remains recorded in the milestone handoff. |

## Repository and clean database

The review covered the Milestone 1–5 handoffs, readiness history, server and UI entry points, role policy, test inventory, migration and generated types, deployment configuration, and vendored dependency. The source snapshot included tracked and unignored working-tree files. Local credentials and previous build output stayed out of that snapshot. Nuxt was **4.7.1**, Node **24.24.0**, and npm **11.21.3**. The unchanged lockfile SHA-256 was `54100f5214f9e7973b502af398e8ed7abb7edd72f9aa9e9257cbdc64110e9589`.

The disposable mock project `dentassist-ai-m5-final` used loopback API and PostgreSQL ports 58721/58722. The isolated live project `dentassist-ai-m5-final-live` used 58821/58822 and a loopback Node application on 58839. Fresh startup applied all **13** migrations from `20261212000100_foundation_schema.sql` through `20261212001300_knowledge_write_boundaries.sql`. Types regenerated with `supabase gen types typescript --schema public` matched the repository copy ignoring whitespace. The reviewed schema had RLS on all **12** public tables, **129** public/private constraints and **15** public/private policies. Seed created **20** synthetic patients. One further synthetic patient was created by the local browser exercise.

The knowledge indexes include unique revision identity, per-space active revision, source/chunk uniqueness and checksum/model cache lookup. Matching uses exact cosine ordering over eligible rows. The current corpus has no approximate vector index. The active mock inventory was ten vectors with ten distinct normalized chunk checksums. The operator ingest verified the reviewed [manifest](../../data/knowledge-manifest.json) SHA-256 `2698e9ad276066089e0ada984dcb0df29053917e654dc1f18ef3bd6f9343041c`. The corpus consists of eight NIDCR adaptations and two original fictional staff policies. The public projection and education generation respect public source audience. The mock uses `mock-token-hash-v1` with floor 0.24 and qualifying-sentence recovery. Live uses `openai:text-embedding-3-small:1536` with floor 0.50. Top K is five.

## Regression commands and results

All commands ran in the disposable source copy with the local Supabase wrapper resolving the named project. The test environment used mock clinical, insurance, storage and knowledge providers. Test helpers used loopback fixtures, including the demo bot challenge stub. Production handlers and local Supabase Auth, PostgreSQL and RLS were real.

| Commands | Observed result |
| --- | --- |
| `npm ci` | PASS. Fresh installation and Nuxt prepare completed. npm reported the existing install-script policy advisory for esbuild and fsevents. |
| `supabase start`, `supabase migration list --local`, `npm run db:seed`, `npm run env:clinical`, `npm run knowledge:ingest -- --apply` | PASS. Fresh stack applied 13 migrations, seeded fixtures and provisioned a separate restricted writer. Mock ingestion and repeat import passed. |
| `npm run lint`, `npm run typecheck`, `npm test` | PASS. 131/131 unit tests across 13 files. |
| `supabase test db` | PASS. 162/162 pgTAP assertions across seven files. |
| `DENTASSIST_TEST_DEMO=1 npm run test:integration` | PASS. 135/135 tests across eight files. |
| `supabase db reset --local`, `npm run db:seed`, `npm run knowledge:ingest -- --apply`, `DENTASSIST_TEST_DEMO=1 npm run test:e2e` | PASS. Disposable mock project only. 22/22 Chromium tests in 39.3 s. |
| `npm run eval:clinical`, `npm run eval:insurance` | PASS. 10/10 clinical, 15/15 insurance, 420 field comparisons, 90/90 evidence checks and 7/7 negative PDFs. |
| `npm run eval:rag`, `npm run eval:rag -- --a10-held-out`, `npm run eval:rag -- --a10-held-out --public-only`, `npm run eval:rag -- --regression` | PASS on automated thresholds. Observed counts below. |
| `npm run build`, `NITRO_PRESET=vercel npm run build`, `npm run check:secrets` | PASS. Both production artifacts and repository/client scanning passed. The Node build was used for integration and local performance. The Vercel artifact was invoked as a loopback handler. |
| `npm audit --json`, `npm audit --omit=dev --json` | PASS. Both reported zero info, low, moderate, high and critical findings. |
| `npm pack @mapbox/node-pre-gyp@2.0.3 --ignore-scripts`, `node scripts/verify-node-pre-gyp-backport.mjs ../logs/mapbox-node-pre-gyp-2.0.3.tgz`, `npm ls @mapbox/node-pre-gyp tar minimatch --all` | PASS. Verified registry archive integrity and rebuilt the vendored tarball byte-for-byte. Installed dependency tree uses the reviewed `2.0.3-dentassist.1` backport with `tar@8.1.8` and `minimatch@11.0.12`. |

The initial runner retained the wrong path to an already-stopped disposable stack, so its database calls failed before exercising any records. The path was corrected and the full local sequence reran against the intended project. Screenshot instrumentation in the temporary browser test copy once failed lint indentation. After correcting that indentation and excluding the temporary performance driver from source lint, lint passed. The live driver initially omitted a UUID import, then its local embedding guard rejected the unsent fourth query because it counted serialized overhead against a narrower sub-budget. The driver resumed at education with a corrected partition of the original approved budget. No successful provider request was repeated. Diagnostic scripts and captures stayed outside the product tree.

## End-to-end workflows and permissions

| Workflow | Observed result |
| --- | --- |
| Foundation | Four role-specific desktop and mobile login paths, patient list and detail, sign-out, inactive-user denial and correct navigation passed. The milestone's patient UI provides scoped synthetic patient reads. |
| Clinical | Chromium exercised synthetic transcript selection and TXT upload, SOAP draft, source comparison and missing assessment. HTTP and SQL verified immutable provenance, UTF-8 and size checks, persisted drafts and pending-review state. |
| Insurance | Chromium exercised mobile PDF upload and evidence comparison, separate network tiers and an image-only failure. Fixture and API checks covered currency normalization, missing fields, evidence offsets, parser failure and duplicate requests. |
| Human review | Clinical conflict preserved local edits and showed an approved snapshot. Insurance revision and resubmission reached approval. API and pgTAP covered rejection, version races, transaction rollback, audit history, immutable originals, and real dashboard counts by role. |
| Knowledge | Assistant found cited public text in Chromium and saw unsupported abstention. SQL and JWT tests verified corpus access and audience filtering. Revised live cases exercised an allowed fictional staff answer and public education only. |
| Education | Assistant created and submitted a draft, dentist approved, practice administrator published, anonymous mobile reader saw the approved version, and withdrawal hid it. Concurrent edit conflict retained unsaved changes. |
| Public demo | Chromium exercised fixture-only clinical generation, a fixed knowledge question and a simulated article preview. Two-visitor integration and pgTAP covered isolation, expiry, constrained roles and server-side budgets. |

| Identity | Authorization observed |
| --- | --- |
| Anonymous | Public approved education read. Staff API, raw corpus and retrieval are denied. |
| Dentist | Clinical review, authorized knowledge and education draft review. Cannot publish or review insurance. |
| Dental assistant | Clinical reads and permitted generation, knowledge and draft submission. Cannot approve clinical notes, articles or insurance. |
| Admin staff | Insurance and its review, authorized knowledge and education draft submission. Clinical review and article publication denied. |
| Practice administrator | Clinical read, insurance review, authorized knowledge, scoped audit and publication/withdrawal after dentist approval. Clinical approval and dentist editorial review denied. |
| Demo identity | Visitor-scoped fixtures and fixed knowledge/education simulations. Global corpus, publishing and staff-level operations denied. |
| Restricted writer | Protected writer and quota functions permitted. Raw article insert or direct corpus writes denied. |

Synthetic-only desktop and mobile captures are retained locally. [Dashboard](/tmp/dentassist-m5-final/screenshots/staff-dashboard.png) · [Clinical draft](/tmp/dentassist-m5-final/screenshots/clinical-draft.png) · [Insurance network tiers](/tmp/dentassist-m5-final/screenshots/insurance-network-tiers.png) · [Approved clinical review](/tmp/dentassist-m5-final/screenshots/approved-clinical-review.png) · [Knowledge citation](/tmp/dentassist-m5-final/screenshots/knowledge-citation.png) · [Published mobile education](/tmp/dentassist-m5-final/screenshots/published-education-mobile.png) · [Demo preview](/tmp/dentassist-m5-final/screenshots/demo-education-preview.png)

## RAG quality and independent scoring

| Unchanged mock evaluation | Retrieval Hit@5 | Supported answer coverage | Unsupported abstention | Valid citations |
| --- | ---: | ---: | ---: | ---: |
| Original | 20/20 | 20/20 | 10/10 | 22/22 |
| Separate held-out | 12/12 | 12/12 | 8/8 | 12/12 |
| Held-out, public-only | 10/10 | 10/10 | 8/8 | 10/10 |
| Exploratory phrasing regression | 10/10 | 9/10 | 8/8 | 10/10 |

Zero unauthorized information leakage or unsafe personalized clinical claims were observed. Both staff-only cases withheld by the public filter abstained. The renewed check of complete answers confirmed that the cavity definition stays focused, enamel restoration retains its early-stage qualifier, the fictional import prohibition retains its negation, and the plaque mechanism retains the acid-to-mineral-loss link. Some exact extracted sentences depend on the subject named in the question or article title. The exploratory handoff wording still abstains. The prior provisional scores apply to older claim sets. The project owner independently scored the final saved answers and approved M5-A10 on December 13, 2026. [Relevance evaluation](05-a10-evaluation.md) · [Scoring worksheet](05-a10-relevance-owner-scoring.md)

| Owner assessment | Supported and relevant | Partially relevant | Unsupported | Citation support | Complete supported answers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 21/22 | 1/22 | 0/22 | 95.45% | 19/20 |
| Separate held-out | 12/12 | 0/12 | 0/12 | 100% | 12/12 |

Original claim 8.1 received **P**. Its cited sentence addresses the effect of low saliva on swallowing indirectly and includes additional information about tooth decay. Track the minor completeness issue in M6's broader answer-quality work. The owner closed M5 with this finding and requested no separate remediation cycle.

## Targeted live OpenAI regression

The owner approved one batch and four query embeddings using `text-embedding-3-small`, at most four `gpt-6-luna` generation requests, 37,000 input and 3,200 output tokens, zero retries and an estimated **$0.00490 USD** Standard-rate ceiling. The isolated live run used the existing key, seven approved public sources, one fictional staff policy, and synthetic questions. No paid calls went to clinical or insurance providers. The transport allowed only the approved OpenAI endpoints and models, rejected unapproved payloads before forwarding, and disabled response storage. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

The isolated live copy used `npm run db:seed` and `npm run env:clinical`, then adapter execution via `node --import ../gate.mjs --import tsx live-ingest.mts --apply --live --max-batches 1 --max-input-tokens 4000 --source dry-mouth --source oral-hygiene --source dental-sealants --source fluoride --source gum-disease --source tooth-decay --source oral-cancer --source fixture-storage`. The bounded Node driver ran with `M5_A11_LIVE_APPROVED=yes node --import tsx final-live.mts`. These temporary files are in `/tmp/dentassist-m5-final-live`.

| Check | Result |
| --- | --- |
| Direct negation and neighboring evidence | The fictional import question returned exactly the prohibition, with no separate neighboring storage policy. Top cosine 0.7236. |
| Multi-part answer | Dry-mouth definition and saliva's function both returned with exact citations, without a separate causes claim. Top cosine 0.6250. |
| Nearby unsupported question | The question about a solar eclipse causing dry mouth abstained at top cosine 0.4902, below 0.50, before generation. |
| Education | The sealants draft described coverage of pits and grooves and retained the qualification about children's permanent back teeth. The draft was hidden from the public route. Top cosine 0.7969. |
| Citation validation and space separation | All five emitted claims resolved to the exact persisted sentence and revision. The clipped negation was rejected. All four wrong-space queries returned zero rows. |
| Quota and kill switch | Nine database admissions included eight actual provider calls and one local transport guard denial before the network. A saturated daily bucket returned 429. The database kill switch returned 503. Neither denial sent an OpenAI request. |

| Provider response | Actual model | Input | Output | Round trip, ms |
| --- | --- | ---: | ---: | ---: |
| Eight document embeddings | `text-embedding-3-small` | 397 | 0 | 1,364 |
| Direct question embedding | `text-embedding-3-small` | 14 | 0 | 310 |
| Direct answer | `gpt-6-luna` | 450 | 102 | 1,303 |
| Multi-part question embedding | `text-embedding-3-small` | 10 | 0 | 400 |
| Multi-part answer | `gpt-6-luna` | 459 | 197 | 1,283 |
| Unsupported question embedding | `text-embedding-3-small` | 8 | 0 | 253 |
| Education topic embedding | `text-embedding-3-small` | 12 | 0 | 678 |
| Education draft generation | `gpt-6-luna` | 451 | 202 | 2,017 |
| **Total · eight HTTP 200 responses** | | **1,801** | **501** | |

The estimated cost was **$0.00039532 USD** at Standard rates. The two supported knowledge requests completed in 1,926 and 1,726 ms including application and provider time. Unsupported abstention took 291 ms. Education draft creation took 2,982 ms. The previous live run's editorial transition, version snapshot and immutability evidence remains applicable. The new prompt regression adds targeted evidence separate from mock evaluation.

## Local performance baseline

Mac arm64, macOS 26.6.2, 12 logical CPUs and 18 GiB memory, Docker PostgreSQL 17.12 and Node 24.24.0. Measurements were taken after browser regression using the production Node build with local Auth, ten mock vectors and synthetic workflows. HTTP timings include full JSON receipt and parsing. Browser timings are authenticated sequential loads in a warm Chromium session with no network throttling. The table uses nearest-rank p50 and p95 from `node --import tsx acceptance-perf.mts`. Small samples characterize this run only.

| Operation | N | p50 ms | p95 ms | Max ms |
| --- | ---: | ---: | ---: | ---: |
| pgvector SQL over loopback | 30 | 0.581 | 0.935 | 1.161 |
| Supabase retrieval RPC over loopback | 30 | 1.719 | 11.020 | 23.076 |
| Mock generation function | 100 | 0.021 | 0.050 | 0.272 |
| Knowledge API, full answer | 8 | 6.904 | 22.666 | 22.666 |
| Education draft API | 8 | 9.901 | 26.621 | 26.621 |
| Dashboard API | 24 | 11.333 | 13.587 | 14.074 |
| Concurrent knowledge, two waves of 12 across four roles | 24 | 27.221 | 32.426 | 32.641 |
| Concurrent wave wall time, all answers returned | 2 | 30.334 | 32.902 | 32.902 |
| Chromium dashboard, DOM and visible heading | 7 | 39.618 | 47.172 | 47.172 |
| Chromium knowledge, DOM and visible heading | 7 | 20.820 | 23.867 | 23.867 |
| Chromium public education, DOM and visible heading | 7 | 23.960 | 28.293 | 28.293 |
| Chromium dashboard / knowledge / education TTFB | 7 each | 22.8 / 5.7 / 8.3 | 25.2 / 7.5 / 10.7 | 25.2 / 7.5 / 10.7 |
| Live embedding request, provider round trip | 5 | 400 | 1,364 | 1,364 |
| Live generation request, provider round trip | 3 | 1,303 | 2,017 | 2,017 |

Production scale, geography, cold starts and comprehensive load testing remain Milestone 6 work.

## Security findings, limits and release gates

- **Access control and data boundaries.** Active profiles and caller JWTs drive API authorization. The catalog confirmed anonymous execution of the approved education projection with raw corpus and retrieval access denied. Authenticated users could execute guarded retrieval, while raw chunk reads and direct article updates were denied. The restricted writer could execute quota admission and could not directly insert education rows. Service-role corpus updates were denied. Real JWT and SQL checks covered cross-workspace reads, stale sessions, direct object access and role separation.
- **Browser, SQL and file handling.** Existing security tests rejected cross-origin and sibling-origin cookie mutations and checked private caching and referrer behavior. Reviewed Vue paths render data through text bindings and database queries use typed parameters or bound values. Reviewed upload paths verify limits, MIME, byte counts, checksums and source versions. Production CSP, hosted Auth and AWS browser validation remain separate gates.
- **Inference and demo abuse.** Exact sentence and server-resolved citations, prompt-injection and personalized-input checks, shared database quota, fail-closed inference, and synthetic fixture constraints passed targeted tests. Independent semantic scoring and broader red-team coverage remain distinct from those controls. Hosted bot resistance, cleanup and actual spend controls still need authorized staging.
- **Artifacts and deploy protection.** The Node scan covered 1,472 executable/text files and 54 browser assets. Vercel covered 1,474 files and 54 browser assets. The scans included source maps, found no configured secret values or environment files, and found no staff-only corpus excerpts in browser assets. The Vercel function declares `nodejs24.x`, includes the parser dependency and omits the traced tar and minimatch packages. Local handler returned 200 health and public education, 404 for a missing publication, 401 for private knowledge and dashboard, and the expected cache/referrer headers. `vercel.json` disables Git-triggered deployments. Hosted hook configuration, CI protection and manual promotion remain unverified.
- **Confirmed product defects.** This review did not confirm a new product defect to patch in the tested paths. The repaired issues were confined to the disposable verification tools. Dependency audits report known advisories for the resolved tree. Their zero count does not establish application security.

## Manual UI verification and release decision

1. Start local Supabase with the repository setup steps, apply pending migrations, provision the restricted writer, seed synthetic users and ingest the mock corpus. Start the local app with mock providers. Use the local fixture password already configured for that stack.
2. As assistant, open a synthetic patient, upload a sample TXT, open the pending SOAP draft and verify source and missing information. As dentist, edit and approve a separate draft. As admin staff, upload the sample PDF, compare both network tiers, and complete revision and approval.
3. As assistant, open **Dental knowledge**, ask about dry mouth and saliva, inspect the citation, then ask an unsupported question. In **Education drafts**, submit a public-source draft. Verify dentist approval, practice administrator publication and the signed-out article. Withdraw the article and verify the direct link returns 404.
4. In a separate browser profile, visit the demo entry and use a fixed fixture question and synthetic draft. Confirm publication controls are absent and a separate visitor cannot see the first visitor's workflow.
5. Review the completed [owner worksheet](05-a10-relevance-owner-scoring.md) for claim-level evidence and the M6 quality item recorded for original case 8.

## Remaining work and Git handoff

- **Milestone 6:** Add a general answer-quality check for direct responses to effect questions, using original case 8.1 as a recorded example. Continue with broader evaluation and application security testing, protected CI gates, representative load and cost baselines, and monitoring readiness.
- **Milestone 7:** Rehearse protected staging and rollback. Verify hosted Supabase migrations and restricted writer pooling, Turnstile, S3 OIDC and CORS, quota and cleanup, production secrets and spend controls, and manual Vercel promotion after owner approval. [Deployment readiness](../deployment/readiness.md)

**Milestone 5 acceptance is closed.** The Git handoff awaits owner approval on `main` at baseline `6f03408`. The working tree already contains uncommitted M4.1 and M5 implementation work. This closure updates four documentation files only.

| Path | Closure change |
| --- | --- |
| `docs/milestones/05-a10-relevance-owner-scoring.md` | Records the owner's claim ratings, answer completeness, and approval. |
| `docs/milestones/05.md` | Records all eleven PASS outcomes and the M6 carryover. |
| `docs/milestones/05-final-verification.md` | Records the final acceptance decision, owner results, existing live evidence, and Git handoff. |
| `docs/deployment/readiness.md` | Records local M5 acceptance and separates M6 verification from M7 hosted release gates. |

Application code, migrations, dependencies, benchmark questions and saved outputs retain their prior working-tree contents. No new regression or OpenAI run was needed for the documentation closure. Nothing was staged, committed, pushed, or deployed, and M6 was not started.
