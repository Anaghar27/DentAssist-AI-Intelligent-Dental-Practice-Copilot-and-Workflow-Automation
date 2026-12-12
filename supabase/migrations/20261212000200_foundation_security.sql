-- DentAssist AI | Milestone 1 | Grants, RLS policies, helper functions and guard triggers
--
-- Model
--   * Supabase Auth verifies identity (JWT). PostgreSQL RLS enforces row access using auth.uid().
--   * Role and activation come ONLY from public.profiles, never from JWT/user metadata.
--   * Default deny: RLS is enabled on every table; anon has no table privileges at all;
--     authenticated has SELECT only on the tables M1 needs to read. No INSERT/UPDATE/DELETE
--     privileges are granted to anon or authenticated on any table in M1.
--   * service_role (seed scripts only, never shipped to the app) keeps its Supabase defaults.
--   * Guard triggers add defense in depth that also applies to privileged sessions:
--     protected profile columns, immutable generated results, append-only reviews/audit logs.

-- ---------------------------------------------------------------------------------------------
-- 1. Default privileges: future tables/functions in public are NOT exposed automatically.
--    Later milestones must grant explicitly.
-- ---------------------------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Table privileges (explicit, least privilege).
-- ---------------------------------------------------------------------------------------------
revoke all on table
  public.profiles, public.patients, public.documents, public.workflows,
  public.clinical_notes, public.insurance_records, public.reviews,
  public.knowledge_sources, public.knowledge_chunks, public.education_articles,
  public.audit_logs, public.ai_runs
from public, anon, authenticated;

grant select on table
  public.profiles, public.patients, public.documents, public.workflows,
  public.clinical_notes, public.insurance_records, public.reviews,
  public.audit_logs, public.ai_runs
to authenticated;
-- knowledge_sources, knowledge_chunks, education_articles: no grants until M5.

-- ---------------------------------------------------------------------------------------------
-- 3. Helper functions (private schema, not reachable through the Data API).
-- ---------------------------------------------------------------------------------------------

-- Role of the calling user, or NULL when the caller has no ACTIVE profile.
-- SECURITY DEFINER so policies on other tables (and on profiles itself) can consult profiles
-- without recursive RLS evaluation. It takes no arguments and only ever reads the caller's own
-- row (auth.uid()), so it cannot be used to probe other users.
create or replace function private.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles as p
  where p.id = (select auth.uid())
    and p.is_active
$$;

-- Whether the calling active staff member may read a record category.
--   clinical:  dentist, assistant, practice_admin
--   insurance: admin_staff, practice_admin
create or replace function private.can_read_category(category text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    case category
      when 'clinical'  then private.current_staff_role() in ('dentist', 'assistant', 'practice_admin')
      when 'insurance' then private.current_staff_role() in ('admin_staff', 'practice_admin')
      else false
    end,
    false)
$$;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.current_staff_role() to authenticated;
grant execute on function private.can_read_category(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Row level security.
-- ---------------------------------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.patients            enable row level security;
alter table public.documents           enable row level security;
alter table public.workflows           enable row level security;
alter table public.clinical_notes      enable row level security;
alter table public.insurance_records   enable row level security;
alter table public.reviews             enable row level security;
alter table public.knowledge_sources   enable row level security;
alter table public.knowledge_chunks    enable row level security;
alter table public.education_articles  enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.ai_runs             enable row level security;

-- profiles: own active profile; active practice admins may read all staff profiles.
create policy profiles_select_own_active on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) and is_active);

create policy profiles_select_practice_admin on public.profiles
  for select to authenticated
  using ((select private.current_staff_role()) = 'practice_admin');

-- patients: any active staff member.
create policy patients_select_active_staff on public.patients
  for select to authenticated
  using ((select private.current_staff_role()) is not null);

-- documents: only the category the caller is authorized for.
create policy documents_select_authorized_category on public.documents
  for select to authenticated
  using (
    case document_type
      when 'clinical_transcript' then (select private.can_read_category('clinical'))
      when 'insurance_pdf'       then (select private.can_read_category('insurance'))
      else false
    end
  );

-- workflows: only the category the caller is authorized for.
create policy workflows_select_authorized_category on public.workflows
  for select to authenticated
  using (
    case workflow_type
      when 'clinical'  then (select private.can_read_category('clinical'))
      when 'insurance' then (select private.can_read_category('insurance'))
      else false
    end
  );

-- clinical_notes / insurance_records: through a matching, visible workflow.
create policy clinical_notes_select_via_workflow on public.clinical_notes
  for select to authenticated
  using (
    (select private.can_read_category('clinical'))
    and exists (
      select 1 from public.workflows as w
      where w.id = clinical_notes.workflow_id and w.workflow_type = 'clinical')
  );

create policy insurance_records_select_via_workflow on public.insurance_records
  for select to authenticated
  using (
    (select private.can_read_category('insurance'))
    and exists (
      select 1 from public.workflows as w
      where w.id = insurance_records.workflow_id and w.workflow_type = 'insurance')
  );

-- reviews: only for workflows the caller can see (workflows RLS applies inside EXISTS).
create policy reviews_select_via_workflow on public.reviews
  for select to authenticated
  using (exists (select 1 from public.workflows as w where w.id = reviews.workflow_id));

-- ai_runs: only workflow-linked runs for visible workflows. Article runs stay hidden until M5.
create policy ai_runs_select_via_workflow on public.ai_runs
  for select to authenticated
  using (
    workflow_id is not null
    and exists (select 1 from public.workflows as w where w.id = ai_runs.workflow_id)
  );

-- audit_logs: active practice admins only.
create policy audit_logs_select_practice_admin on public.audit_logs
  for select to authenticated
  using ((select private.current_staff_role()) = 'practice_admin');

-- knowledge_sources, knowledge_chunks, education_articles: RLS enabled, no policies => deny all.

-- ---------------------------------------------------------------------------------------------
-- 5. Guard triggers (defense in depth; independent of grants).
-- ---------------------------------------------------------------------------------------------

-- Ordinary API roles may never change identity, role or activation, even if a later milestone
-- grants UPDATE on other profile columns.
create or replace function private.guard_profile_protected_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      raise exception 'profiles can only be provisioned by an administrator'
        using errcode = '42501';
    end if;
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.created_at is distinct from old.created_at then
      raise exception 'profile role, activation and identity are administrator-controlled'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_protected_columns
  before insert or update on public.profiles
  for each row execute function private.guard_profile_protected_columns();

-- Workflow identity/linkage is immutable once created.
create or replace function private.guard_workflow_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.patient_id is distinct from old.patient_id
     or new.document_id is distinct from old.document_id
     or new.workflow_type is distinct from old.workflow_type
     or new.created_by is distinct from old.created_by
     or new.idempotency_key is distinct from old.idempotency_key
     or new.request_hash is distinct from old.request_hash
     or new.created_at is distinct from old.created_at then
    raise exception 'workflow identity and linkage are immutable' using errcode = '42501';
  end if;
  if new.version < old.version then
    raise exception 'workflow version cannot decrease' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger workflows_guard_identity
  before update on public.workflows
  for each row execute function private.guard_workflow_identity();

-- Generated (machine-produced) results are immutable; review edits go to reviewed_* columns.
create or replace function private.guard_clinical_note_generated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.workflow_id is distinct from old.workflow_id
     or new.generated_note is distinct from old.generated_note
     or new.source_evidence is distinct from old.source_evidence
     or new.created_at is distinct from old.created_at then
    raise exception 'generated clinical results are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger clinical_notes_guard_generated
  before update on public.clinical_notes
  for each row execute function private.guard_clinical_note_generated();

create or replace function private.guard_insurance_record_extracted()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.workflow_id is distinct from old.workflow_id
     or new.extracted_data is distinct from old.extracted_data
     or new.field_evidence is distinct from old.field_evidence
     or new.created_at is distinct from old.created_at then
    raise exception 'extracted insurance results are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger insurance_records_guard_extracted
  before update on public.insurance_records
  for each row execute function private.guard_insurance_record_extracted();

-- Review history and audit logs are append-only for every role.
create or replace function private.reject_append_only_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create trigger reviews_append_only
  before update or delete on public.reviews
  for each row execute function private.reject_append_only_change();

create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.reject_append_only_change();

-- Trigger functions are not callable directly by API roles.
revoke all on function
  private.set_updated_at(),
  private.guard_profile_protected_columns(),
  private.guard_workflow_identity(),
  private.guard_clinical_note_generated(),
  private.guard_insurance_record_extracted(),
  private.reject_append_only_change()
from public, anon, authenticated;
