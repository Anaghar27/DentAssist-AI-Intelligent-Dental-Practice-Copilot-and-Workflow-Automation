-- DentAssist AI | Milestone 1 | Foundation schema
--
-- Creates the twelve foundation tables, the pgvector extension, constraints and indexes.
-- Access control (grants, RLS, helper functions, guard triggers) lives in the next migration,
-- 20261212000200_foundation_security.sql.
--
-- Conventions
--   * All primary keys are UUIDs (gen_random_uuid()).
--   * Timestamps are timestamptz with explicit defaults.
--   * Enumerated values are text + CHECK constraints (easier to evolve with additive migrations).
--   * Staff foreign keys reference public.profiles(id).
--   * Foreign keys that would destroy history use ON DELETE RESTRICT. Deactivate staff instead of
--     deleting them (profiles.is_active = false).
--   * No real patient identifiers. Patients are synthetic and constrained to DEMO-P### codes.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Private schema for helper and trigger functions. It is NOT exposed through the Data API
-- (supabase/config.jsonc only exposes public and graphql_public).
-- ---------------------------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;

-- Generic updated_at maintenance.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- profiles: one row per staff member, 1:1 with auth.users.
-- Roles are never read from user-editable auth metadata.
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 200),
  role        text not null check (role in ('dentist', 'assistant', 'admin_staff', 'practice_admin')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'Staff profiles. Role and activation are administrator-controlled only.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- patients: fictional patient references only.
-- ---------------------------------------------------------------------------------------------
create table public.patients (
  id            uuid primary key default gen_random_uuid(),
  patient_code  text not null unique check (patient_code ~ '^DEMO-P[0-9]{3,6}$'),
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 120),
  age_group     text check (age_group in ('child', 'teen', 'adult', 'senior')),
  is_synthetic  boolean not null default true check (is_synthetic),
  created_by    uuid not null references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now()
);
comment on table public.patients is 'Synthetic patient references for the portfolio demo. No real identifiers.';

create index patients_created_by_idx on public.patients (created_by);

-- ---------------------------------------------------------------------------------------------
-- documents: uploaded source documents (object storage itself arrives in a later milestone).
-- ---------------------------------------------------------------------------------------------
create table public.documents (
  id                 uuid primary key default gen_random_uuid(),
  patient_id         uuid not null references public.patients (id) on delete restrict,
  uploaded_by        uuid not null references public.profiles (id) on delete restrict,
  document_type      text not null check (document_type in ('clinical_transcript', 'insurance_pdf')),
  original_filename  text not null check (char_length(original_filename) between 1 and 255),
  object_key         text not null unique check (char_length(object_key) between 1 and 1024),
  object_version     text,
  mime_type          text not null check (char_length(mime_type) between 3 and 255),
  size_bytes         bigint not null check (size_bytes >= 0),
  checksum           text not null check (checksum ~ '^[a-f0-9]{64}$'),
  upload_status      text not null default 'pending' check (upload_status in ('pending', 'verified', 'rejected')),
  created_at         timestamptz not null default now(),
  verified_at        timestamptz,
  constraint documents_verified_at_matches_status
    check ((upload_status = 'verified') = (verified_at is not null)),
  -- Target for the workflows composite FK (keeps patient + type linkage consistent).
  constraint documents_id_patient_type_key unique (id, patient_id, document_type)
);

create index documents_patient_id_idx on public.documents (patient_id);
create index documents_uploaded_by_idx on public.documents (uploaded_by);

-- ---------------------------------------------------------------------------------------------
-- workflows: one processing run of a document. State changes are reserved for later milestones.
-- ---------------------------------------------------------------------------------------------
create table public.workflows (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null references public.patients (id) on delete restrict,
  document_id      uuid not null,
  workflow_type    text not null check (workflow_type in ('clinical', 'insurance')),
  -- Derived, not writable: the document type that a workflow of this type must reference.
  document_type    text not null generated always as (
                     case workflow_type
                       when 'clinical' then 'clinical_transcript'
                       when 'insurance' then 'insurance_pdf'
                     end
                   ) stored,
  status           text not null default 'submitted' check (status in (
                     'submitted', 'processing', 'pending_review', 'needs_revision',
                     'approved', 'rejected', 'failed')),
  created_by       uuid not null references public.profiles (id) on delete restrict,
  idempotency_key  text not null check (char_length(idempotency_key) between 8 and 200),
  request_hash     text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  version          integer not null default 1 check (version >= 1),
  attempt_count    integer not null default 0 check (attempt_count >= 0),
  error_code       text check (error_code is null or char_length(error_code) between 1 and 100),
  started_at       timestamptz,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint workflows_idempotency_key unique (created_by, workflow_type, idempotency_key),
  -- Patient/document linkage and workflow/document type cannot disagree.
  constraint workflows_document_fk foreign key (document_id, patient_id, document_type)
    references public.documents (id, patient_id, document_type) on delete restrict,
  constraint workflows_completed_after_started
    check (completed_at is null or started_at is null or completed_at >= started_at),
  -- Target for the result-table composite FKs (result type must match workflow type).
  constraint workflows_id_type_key unique (id, workflow_type)
);

create index workflows_patient_id_idx on public.workflows (patient_id);
create index workflows_document_fk_idx on public.workflows (document_id, patient_id, document_type);
create index workflows_created_by_idx on public.workflows (created_by);
create index workflows_type_status_created_idx on public.workflows (workflow_type, status, created_at);

create trigger workflows_set_updated_at
  before update on public.workflows
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- clinical_notes: result of a clinical workflow (1:0..1).
-- ---------------------------------------------------------------------------------------------
create table public.clinical_notes (
  id                   uuid primary key default gen_random_uuid(),
  workflow_id          uuid not null unique,
  workflow_type        text not null generated always as ('clinical') stored,
  generated_note       jsonb not null check (jsonb_typeof(generated_note) = 'object'),
  reviewed_note        jsonb check (reviewed_note is null or jsonb_typeof(reviewed_note) = 'object'),
  source_evidence      jsonb not null default '[]'::jsonb check (jsonb_typeof(source_evidence) = 'array'),
  validation_warnings  jsonb not null default '[]'::jsonb check (jsonb_typeof(validation_warnings) = 'array'),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint clinical_notes_workflow_fk foreign key (workflow_id, workflow_type)
    references public.workflows (id, workflow_type) on delete restrict
);

create index clinical_notes_workflow_fk_idx on public.clinical_notes (workflow_id, workflow_type);

create trigger clinical_notes_set_updated_at
  before update on public.clinical_notes
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- insurance_records: result of an insurance workflow (1:0..1).
-- ---------------------------------------------------------------------------------------------
create table public.insurance_records (
  id                   uuid primary key default gen_random_uuid(),
  workflow_id          uuid not null unique,
  workflow_type        text not null generated always as ('insurance') stored,
  extracted_data       jsonb not null check (jsonb_typeof(extracted_data) = 'object'),
  reviewed_data        jsonb check (reviewed_data is null or jsonb_typeof(reviewed_data) = 'object'),
  field_evidence       jsonb not null default '{}'::jsonb check (jsonb_typeof(field_evidence) = 'object'),
  validation_warnings  jsonb not null default '[]'::jsonb check (jsonb_typeof(validation_warnings) = 'array'),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint insurance_records_workflow_fk foreign key (workflow_id, workflow_type)
    references public.workflows (id, workflow_type) on delete restrict
);

create index insurance_records_workflow_fk_idx on public.insurance_records (workflow_id, workflow_type);

create trigger insurance_records_set_updated_at
  before update on public.insurance_records
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- reviews: append-only review history for a workflow (1:N).
-- ---------------------------------------------------------------------------------------------
create table public.reviews (
  id                 uuid primary key default gen_random_uuid(),
  workflow_id        uuid not null references public.workflows (id) on delete restrict,
  reviewer_id        uuid not null references public.profiles (id) on delete restrict,
  decision           text not null check (decision in ('approve', 'reject', 'request_revision')),
  comment            text check (comment is null or char_length(comment) <= 4000),
  previous_version   integer not null check (previous_version >= 1),
  resulting_version  integer not null,
  reviewed_snapshot  jsonb not null check (jsonb_typeof(reviewed_snapshot) = 'object'),
  created_at         timestamptz not null default now(),
  constraint reviews_version_increases check (resulting_version > previous_version)
);

create index reviews_workflow_id_idx on public.reviews (workflow_id, created_at);
create index reviews_reviewer_id_idx on public.reviews (reviewer_id);

-- ---------------------------------------------------------------------------------------------
-- knowledge_sources / knowledge_chunks: RAG corpus foundation (populated in a later milestone).
-- ---------------------------------------------------------------------------------------------
create table public.knowledge_sources (
  id             uuid primary key default gen_random_uuid(),
  source_key     text not null unique check (source_key ~ '^[a-z0-9]+(?:[-_.][a-z0-9]+)*$'),
  title          text not null check (char_length(btrim(title)) between 1 and 300),
  source_url     text not null check (source_url ~ '^https://'),
  publisher      text not null check (char_length(btrim(publisher)) between 1 and 200),
  audience       text not null check (audience in ('public', 'staff_only')),
  license_notes  text not null,
  retrieved_at   timestamptz not null,
  content_hash   text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

create table public.knowledge_chunks (
  id               uuid primary key default gen_random_uuid(),
  -- Chunks are derived data owned by their source.
  source_id        uuid not null references public.knowledge_sources (id) on delete cascade,
  chunk_index      integer not null check (chunk_index >= 0),
  section_title    text,
  content          text not null check (char_length(btrim(content)) > 0),
  embedding        extensions.vector(1536),
  embedding_model  text,
  token_count      integer check (token_count is null or token_count >= 0),
  checksum         text not null check (checksum ~ '^[a-f0-9]{64}$'),
  created_at       timestamptz not null default now(),
  constraint knowledge_chunks_source_chunk_key unique (source_id, chunk_index),
  constraint knowledge_chunks_source_checksum_key unique (source_id, checksum),
  constraint knowledge_chunks_embedding_model_pair
    check ((embedding is null) = (embedding_model is null))
);
-- Note: no HNSW/IVFFlat index and no retrieval RPC in M1 (see spec).

-- ---------------------------------------------------------------------------------------------
-- education_articles: patient education content (portal arrives in a later milestone).
-- ---------------------------------------------------------------------------------------------
create table public.education_articles (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title              text not null check (char_length(btrim(title)) between 1 and 300),
  category           text not null check (char_length(btrim(category)) between 1 and 100),
  generated_content  jsonb not null check (jsonb_typeof(generated_content) = 'object'),
  reviewed_content   jsonb check (reviewed_content is null or jsonb_typeof(reviewed_content) = 'object'),
  published_content  jsonb check (published_content is null or jsonb_typeof(published_content) = 'object'),
  source_references  jsonb not null default '[]'::jsonb check (jsonb_typeof(source_references) = 'array'),
  status             text not null default 'draft' check (status in (
                       'draft', 'pending_review', 'approved', 'rejected', 'published')),
  version            integer not null default 1 check (version >= 1),
  created_by         uuid not null references public.profiles (id) on delete restrict,
  reviewed_by        uuid references public.profiles (id) on delete restrict,
  published_by       uuid references public.profiles (id) on delete restrict,
  published_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint education_articles_published_complete check (
    status <> 'published'
    or (published_content is not null and published_by is not null and published_at is not null))
);

create index education_articles_created_by_idx on public.education_articles (created_by);
create index education_articles_reviewed_by_idx on public.education_articles (reviewed_by);
create index education_articles_published_by_idx on public.education_articles (published_by);
create index education_articles_status_idx on public.education_articles (status, updated_at);

create trigger education_articles_set_updated_at
  before update on public.education_articles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- audit_logs: append-only audit trail. Never store source contents or secrets in metadata.
-- ---------------------------------------------------------------------------------------------
create table public.audit_logs (
  id                uuid primary key default gen_random_uuid(),
  actor_id          uuid references public.profiles (id) on delete restrict,
  action            text not null check (action ~ '^[a-z][a-z0-9_.]{1,99}$'),
  resource_type     text not null check (resource_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  resource_id       uuid not null,
  previous_version  integer check (previous_version is null or previous_version >= 1),
  new_version       integer check (new_version is null or new_version >= 1),
  metadata          jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at        timestamptz not null default now()
);

create index audit_logs_actor_id_idx on public.audit_logs (actor_id);
create index audit_logs_resource_idx on public.audit_logs (resource_type, resource_id, created_at);
create index audit_logs_created_at_idx on public.audit_logs (created_at);

-- ---------------------------------------------------------------------------------------------
-- ai_runs: model invocation telemetry (no prompts or outputs stored here).
-- ---------------------------------------------------------------------------------------------
create table public.ai_runs (
  id              uuid primary key default gen_random_uuid(),
  workflow_id     uuid references public.workflows (id) on delete restrict,
  article_id      uuid references public.education_articles (id) on delete restrict,
  requested_by    uuid not null references public.profiles (id) on delete restrict,
  task_type       text not null check (char_length(btrim(task_type)) between 1 and 100),
  provider        text not null check (char_length(btrim(provider)) between 1 and 100),
  model_id        text not null check (char_length(btrim(model_id)) between 1 and 200),
  prompt_version  text not null check (char_length(btrim(prompt_version)) between 1 and 100),
  status          text not null check (status in ('running', 'succeeded', 'failed')),
  latency_ms      integer check (latency_ms is null or latency_ms >= 0),
  input_tokens    integer check (input_tokens is null or input_tokens >= 0),
  output_tokens   integer check (output_tokens is null or output_tokens >= 0),
  error_code      text check (error_code is null or char_length(error_code) between 1 and 100),
  created_at      timestamptz not null default now(),
  constraint ai_runs_single_subject check (num_nonnulls(workflow_id, article_id) <= 1)
);

create index ai_runs_workflow_id_idx on public.ai_runs (workflow_id);
create index ai_runs_article_id_idx on public.ai_runs (article_id);
create index ai_runs_requested_by_idx on public.ai_runs (requested_by);
create index ai_runs_created_at_idx on public.ai_runs (created_at);
