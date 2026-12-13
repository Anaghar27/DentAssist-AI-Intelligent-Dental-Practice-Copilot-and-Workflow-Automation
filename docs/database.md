# Database

Local Supabase PostgreSQL 17 (`public.ecr.aws/supabase/postgres:17.12.0.006`), pgvector 0.8.2.

## Migrations

| ID | File | Contents |
| --- | --- | --- |
| `20261212000100` | `foundation_schema.sql` | `vector` extension (schema `extensions`), `private` schema, 12 tables, constraints, indexes, `updated_at` triggers |
| `20261212000200` | `foundation_security.sql` | default privileges, explicit grants, helper functions, RLS policies, guard triggers |
| `20261212000300` | `clinical_storage.sql` | Managed source metadata and immutable version guard, restricted document column grants, controlled clinical writer |

Migrations are additive and ordered. Never edit an applied migration. Verify locally with
`npm run db:reset` (local Docker database only).

## Tables

All primary keys are `uuid` (`gen_random_uuid()`). Timestamps are `timestamptz` with defaults.
Enumerations are `text` + `CHECK`. Staff FKs reference `profiles(id)`.

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `profiles` | Staff, 1:1 with `auth.users` (cascade from auth user) | role ∈ dentist, assistant, admin_staff, practice_admin; `is_active` |
| `patients` | Fictional patients | `patient_code` unique, `^DEMO-P[0-9]{3,6}$`; `is_synthetic` must be true; age_group ∈ child, teen, adult, senior |
| `documents` | Source documents, with versioned storage for M2 clinical transcripts | type ∈ clinical_transcript, insurance_pdf; `object_key` unique; `size_bytes ≥ 0`; SHA-256 checksum; status ∈ pending, verified, rejected; `verified_at` iff verified |
| `workflows` | One processing run | type ∈ clinical, insurance; 7 states; `version ≥ 1`; `attempt_count ≥ 0`; unique `(created_by, workflow_type, idempotency_key)`; **composite FK `(document_id, patient_id, document_type)`** to documents, where `document_type` is a generated column derived from `workflow_type` |
| `clinical_notes` | Clinical result (1:0..1) | `workflow_id` unique; composite FK `(workflow_id, 'clinical')` → `workflows(id, workflow_type)` |
| `insurance_records` | Insurance result (1:0..1) | same pattern with `'insurance'` |
| `reviews` | Review history (1:N) | decision ∈ approve, reject, request_revision; `resulting_version > previous_version`; **append-only** |
| `knowledge_sources` | RAG source registry (M5) | `source_key` unique; https URL; audience ∈ public, staff_only |
| `knowledge_chunks` | RAG chunks (M5) | `embedding extensions.vector(1536)`; unique `(source_id, chunk_index)` and `(source_id, checksum)`; embedding/model both null or both set |
| `education_articles` | Patient education (M5) | slug unique; 5 states; `version ≥ 1`; published requires content, publisher and timestamp |
| `audit_logs` | Audit trail | `resource_id uuid`; metadata JSON object; **append-only**; no source contents or secrets |
| `ai_runs` | Model telemetry | links to at most one of workflow/article; non-negative latency and tokens |

### Allowed states

- Workflow: submitted, processing, pending_review, needs_revision, approved, rejected, failed
- Document: pending, verified, rejected
- Article: draft, pending_review, approved, rejected, published

M2 controls document verification and draft generation. Approval, revision, and insurance state changes remain out of scope.

### Deletion behaviour

FKs that could erase history use `ON DELETE RESTRICT` (patients, documents, workflows, reviews,
audit, ai_runs, staff references). Deactivate staff (`is_active = false`) instead of deleting them.
`knowledge_chunks` cascade from their source (derived data). `profiles` cascade from `auth.users`,
but RESTRICT FKs on staff references block deleting any user who has history.

### Indexes

Every FK column (or composite FK) is indexed, plus `workflows (workflow_type, status, created_at)`,
`reviews (workflow_id, created_at)`, `audit_logs (resource_type, resource_id, created_at)` and
`education_articles (status, updated_at)`. No vector index yet (M5).

## Access control

See [security.md](security.md) for the full matrix. Summary:

- `anon`: no privileges on any table.
- `authenticated`: `SELECT` only, on profiles, patients, documents, workflows, clinical_notes,
  insurance_records, reviews, audit_logs and ai_runs. Document grants are column-specific and omit
  storage key and version. Rows are filtered by RLS. No grants on
  knowledge_* or education_articles.
- Helper functions live in schema `private` (not exposed by the Data API):
  `private.current_staff_role()` (SECURITY DEFINER, `search_path = ''`, reads only the caller's own
  active profile) and `private.can_read_category(text)`.

## Guard triggers (apply to every role, including service role)

| Trigger | Effect |
| --- | --- |
| `profiles_guard_protected_columns` | `anon`/`authenticated` can never insert profiles or change id/role/is_active/created_at |
| `workflows_guard_identity` | workflow identity/linkage immutable; version never decreases |
| `clinical_notes_guard_generated` | `generated_note`, `source_evidence` immutable |
| `insurance_records_guard_extracted` | `extracted_data`, `field_evidence` immutable |
| `reviews_append_only`, `audit_logs_append_only` | no UPDATE/DELETE |

## Seed data

`npm run db:seed` (`scripts/seed-demo-data.ts`) is idempotent and local-only:

- 6 auth users (4 active roles, 1 inactive dentist, 1 user without a profile). Roles are written
  only to `profiles`. `user_metadata` is cleared.
- 20 patients `DEMO-P001` to `DEMO-P020` (upsert on `patient_code`).
- Fixed-UUID fixtures (see `scripts/lib/demo-data.ts`): a clinical document → workflow →
  clinical note → review → ai_run on DEMO-P001; an insurance document → workflow → insurance record
  on DEMO-P002; one audit log; one knowledge source/chunk; one education article. They are inserted
  with `ON CONFLICT DO NOTHING`.

## Types

`shared/types/database.ts` is generated (`npm run db:types`) and excluded from lint.

## Clinical write boundary and recovery

`private.clinical_write(uuid,text,jsonb)` is a SECURITY DEFINER function with an empty search
path. Only the dedicated clinical writer role receives execution privileges. Its separate login
has no direct table privileges. `npm run env:clinical` provisions the login from the disposable
local database credentials and writes only the restricted URL to `.env`.

The claim transaction serializes each actor/idempotency key with an advisory transaction lock.
The existing unique key remains the database constraint. A claim reserves pasted-source metadata
and advances the submitted workflow to processing. Atomic success inserts the immutable note,
completes the AI run, and advances the workflow to pending review. Failure updates the workflow
and any started AI run without inserting a note.

Processing claims older than five minutes are marked failed on replay by the original active
caller. A failed or mismatched key cannot be reused. Start a new generation with a new key.
If the database was unavailable during failure persistence, a later same-key replay is the
recovery path. M2 has no background reaper or revision operation.

## Insurance write boundary

Migration `20261212000400_insurance_documents.sql` extends the managed document constraint for
`insurance_pdf`, adds a nullable `ai_runs.schema_version` and freezes M3 draft rows. Existing
insurance RLS and the clinical writer operation retain their grants. The restricted writer login
can execute `private.insurance_write`. That function repeats active role, synthetic patient,
category, source ownership and version checks. It serializes claims, completes the result and AI
run atomically, and records failures without a finalized draft. Only same-key replay by the
original active caller marks a processing claim abandoned after five minutes.
