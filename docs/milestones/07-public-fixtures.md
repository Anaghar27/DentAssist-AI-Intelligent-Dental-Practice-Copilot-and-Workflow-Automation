# Realistic public recruiter fixtures

The owner accepted the local implementation and approved the single demo fixture migration. The migration is applied on hosted demo. The protected application deployment and visitor admission still require separate approval. M7-A2 remains accepted.

## Public workflow

The demo verifies anonymous Auth, then the restricted writer provisions an expiring workspace, one role profile and one patient. Each workspace owns its own patient UUID and `DEMO-P9xx` code. The 30-minute expiry, capacity, quotas, cleanup and row-level access rules remain in force. The previous case used a generic patient label, a short clinical sample and a basic benefits PDF. Those original files are also frozen evaluation inputs.

New workspaces show **Maya Bennett**, age group **adult**. The practice administrator persona can open both workflows for the same patient and can review insurance. The dentist persona can review clinical drafts in its own workspace. The existing role boundaries keep clinical approval with the dentist and keep each workspace's records private. The dashboard reflects new documents, pending reviews and approved outputs. The landing form discloses that AI and document storage are simulated. The public forms only accept the server-selected files, and the public server rejects a runtime configuration that selects a live provider or supplies live provider credentials.

## Exact catalog

The persisted object version is `fixture-` followed by the full SHA-256. The object key contains the visitor's own document UUID. No fixture supplied by the browser is accepted.

| Case | Type | Filename | Bytes | SHA-256 |
| --- | --- | --- | ---: | --- |
| Legacy | Clinical | `clinical-001.txt` | 182 | `73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a` |
| Legacy | Insurance | `cedar.pdf` | 1,411 | `740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d` |
| Maya Bennett | Clinical | `bennett-consultation.txt` | 1,343 | `aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d` |
| Maya Bennett | Insurance | `cedar-harbor-benefits.pdf` | 4,162 | `921eb83d3b3ac8b4e8e6f8d9c1dabee16775930803851915f52a6735cbe5dcfb` |

The clinical draft attributes cold sensitivity and the three-day duration to the patient. It records the observed composite restoration and absence of percussion tenderness for tooth 14. Assessment is null, radiographs were not taken, and human review remains required. The insurance draft matches Maya Bennett and Cedar Harbor PPO, with separate in-network and out-of-network annual maximums of $1,500 and $1,000 and individual deductibles of $50 and $100. It preserves preventive, basic, major and orthodontic coverage percentages as printed, leaves the family deductible unset and requires human review. Both outputs retain source evidence.

## Forward migration and active workspaces

[Migration 20261214000100](../../supabase/migrations/20261214000100_realistic_demo_fixtures.sql) replaces three private function bodies in place. It changes the initial name and age group in `open_demo_workspace`. It centralizes the exact four tuples in a private helper, preserves the reservation scope checks in `assert_demo_writer_scope`, and hardens `demo_fixture_source` to validate the entire tuple before reusing a document. Reservation, verification and workflow claim remain mock-only for visitors. Verification binds the version to the stored checksum. The helper grants no execution to application roles. The existing restricted writer keeps its same seven callable entry points.

The migration adds no tables or columns and updates no existing workspace, patient or document rows. The application selects the case using the owned patient's stored name. A workspace provisioned before the migration keeps its legacy case. Both bundled case versions stay readable by exact checksum through expiry, and the existing owner-operated cleanup reclaims only expired workspaces. Repeating provisioning cannot rename an active workspace or extend its lifetime.

## Hosted approval scope and recovery

The owner approved the single forward migration on **dentassist-demo**. Staff remained outside its scope. Admission and anonymous Auth stayed off throughout. The next checkpoint is explicit approval of the protected application candidate and runtime verification scope. Real Turnstile, visitor enrollment and public promotion require their own approved scopes.

For recovery, keep both asset versions in the protected artifact. Use the existing admission control to pause the demo if needed. A forward migration can restore legacy provisioning for future workspaces while retaining both exact allowlists and existing bindings. The fixture-aware artifact can finish serving active workspaces through their normal expiry when access resumes. Avoid rolling back to an older artifact that lacks the new files while version-bound rows still exist. Verify counts, access and cleanup after recovery.

## Changed files

| Area | Files |
| --- | --- |
| Public entry and fixture forms | `pages/demo.vue`, `pages/insurance/new.vue`, `components/demo/FixtureForm.vue` |
| Packaged assets and server routes | `nuxt.config.ts`, `server/providers/demo-fixtures.ts`, `server/services/documents.ts`, `server/api/demo/generate.post.ts`, `server/api/demo/session.post.ts`, `server/utils/auth.ts` |
| Database | `supabase/migrations/20261214000100_realistic_demo_fixtures.sql`, `supabase/tests/isolated_demo.test.sql` |
| Verification | `tests/unit/public-demo-fixtures.test.ts`, `tests/integration/public-demo.test.ts`, `tests/integration/global-setup.ts`, `tests/e2e/public-demo.spec.ts`, `playwright.config.ts`, `scripts/serve-browser-tests.ts` |
| Documentation | `docs/milestones/07-public-fixtures.md`, `docs/milestones/07-fixture-preview.md`, `docs/milestones/07.md` |

The previously prepared TXT and PDF assets were reused without byte changes. The PDF generator reproduced the exact approved PDF. The migration file SHA-256 is `b7a996a17eef516b0ef52bf74224eefb1dde4e37ba69d4e697a337fcbcb1ac61`.

The local implementation phase used disposable Supabase stacks. Chromium used simulated challenge responses. Hosted Auth, admission, schemas, records, backups and infrastructure were untouched. Infrastructure and OpenAI usage were both $0. The [16-gate ledger](07.md#release-gates) remains at M7-A2 PASS, with M7-A1 and M7-A3 through M7-A16 BLOCKED. AWS eligibility, real Turnstile, CSP enforcement, CI/CD, deployment protection and signed-out hosted verification still need their approved scopes.

## Local verification results

The complete quality gate exited **0** on the disposable local stack. It ran 139 unit tests, 183 pgTAP assertions, 139 integration tests and 25 Chromium scenarios, for **486 passing checks**. Lint, type checking, generated types, seed and corpus repeat, clinical and insurance evaluation, knowledge evaluation, both production builds, performance checks, audits, secret scan and artifact checks passed.

Unit tests rejected missing, truncated and equal-length modified assets, wrong versions, wrong type keys and unsigned uploads. pgTAP verified incorrect filename, size and checksum before or after a valid binding, the exact-version guard and denial of direct S3 and OpenAI requests. Integration verified the same patient in both workflows, legacy and new source reads, cross-visitor and profileless denial, failed workflow persistence, concurrent same-key generation, one document and one workflow on replay, and rejection of unsupported clinical or insurance changes. The expiry and cleanup checks removed only the targeted visitor's workspace. Chromium captured the welcome screen, clinical draft, insurance evidence, completed insurance review and dashboard. The dashboard showed two documents processed, one pending review and one approved output. Earlier browser runs exposed a form hydration race and ambiguous test selectors, which were corrected. The existing cross-tab dashboard refresh assertion passed in about 16 seconds with its original assertion and timing.


## Hosted demo migration execution

December 14, 2026. The authenticated provider inventory matched the two C1 references and the existing DentAssist AI organization in Ohio. Direct operator connections used verified CA and hostnames. Preflight verified 13 ordered versions on both projects ending at `20261212001300`, SSL enforcement, 12 public tables with RLS, 129 constraints, the existing writer ACLs, closed general and anonymous signup, and disabled paid inference and admission. Demo had no Auth users, sessions, workspaces, profiles, patients, documents or workflows. Its 8 public revision-1 mock source/chunk pairs matched the reviewed manifest and stored content hashes.

The encrypted custom-format backup covered `public`, `private`, and `supabase_migrations`. The archive contains the prior function definitions, grants and corpus. Decryption reproduced the 240,798-byte archive and its SHA-256 `edd4773701885675574a4d9ac4c71b8d0c7dbe0bc509a69cb16c3885d93ea5da`; `pg_restore --list` confirmed the expected archive entries. The encrypted preflight function and grant snapshot, archive, and sanitized verification summary are in the restricted operator backup directory. The key is stored separately. The existing C1 backups were preserved. A restore rehearsal remains M7-A14 evidence.

The exact reviewed file SHA-256 matched the digest above. The targeted dry run selected only `20261214000100_realistic_demo_fixtures.sql` with Vault skipped. The Supabase CLI apply exited 0, as did the final read-only verification.

| Target | Approved ref | Before | After |
| --- | --- | --- | --- |
| `dentassist-staff` | `ybddfmgmdnmevjmipdeb` | 13 through `20261212001300` | Same 13 |
| `dentassist-demo` | `pstxxvaztnxnjcqskpii` | 13 through `20261212001300` | 14, with only `20261214000100` appended |

The demo before/after snapshot confirmed identical tables, columns, indexes, 129 constraints, policies, table and schema grants, 12 RLS-enabled public tables, and full public-table data hashes. All eight corpus sources and chunks retained their IDs, revisions, content hashes, checksums, and vectors. No Auth users, profiles, patients, workspaces, documents, workflows, or verification sessions were created. The staff snapshot matched in full.

Hosted definitions matched the approved migration for the three replaced functions. Their existing owners, SECURITY DEFINER behavior, empty search paths and grants were preserved. The new helper is owned by `postgres`, immutable, SECURITY INVOKER, and has an empty search path. Its ACL grants execution only to its owner. Catalog checks included inherited privileges and PUBLIC. The restricted login still inherits one writer group and has exactly the seven approved private entry points. Both projects' publishable Data API checks allowed the approved projection (200), denied direct patient reads (401), and left the private schema unexposed (406).

The four catalog tuples passed; wrong filename, size, checksum and category produced 13 denials. Direct helper calls under `anon`, `authenticated`, and `service_role` were denied. The first verifier could not impersonate the writer group. Verification then connected as the actual restricted writer over Supavisor with verified CA and hostname. It denied the helper, internal guard, workspace creation for an unprovisioned identity, and a forged patient association. Public roles and the writer lack patient name mutation privileges. The API authorizes the verified identity, role, and visible patient ID before reading the stored name to select a fixture. The database independently enforces workspace ownership, expiry, exact tuple and version. Live visitor and reverse JWT tests are deferred until the approved Turnstile phase.

## Target-specific deployment and CI checks

Use the full ordered version list tied to the exact project ref in [the environment inventory](../deployment/environment-matrix.md#approved-hosted-migration-histories). Hosted checks in deployment or CI compare each target to its own ledger and fail on drift. Disposable local and CI instances apply all 14 migrations to exercise the demo fixture path. Application startup and Git or Vercel deployment must not apply migrations or synchronize the two projects. The staff application uses the shared C1 schema with demo mode disabled and never calls the demo helper or needs migration 14. Demo requires migration 14 and the compatible artifact before opening admission.

Targeted inspection decoded all four compiled assets from both the retained Node and Vercel builds and matched their exact size, SHA-256, and packaged asset keys. The 486-check baseline was preserved. A second full local gate was unnecessary for the reviewed hosted SQL and documentation changes. The compatible artifact has not been deployed. No additional hosted changes occurred. Infrastructure cost and OpenAI usage were $0. The [16-gate ledger](07.md#release-gates) remains M7-A2 PASS and M7-A1 plus M7-A3 through M7-A16 BLOCKED.
