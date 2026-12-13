-- Public demos use separate anonymous Auth identities and an owner-controlled release switch.
create table private.demo_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
create table private.demo_sessions (
  actor_id uuid primary key references public.profiles(id) on delete cascade,
  expires_at timestamptz not null
);
create index demo_sessions_expiry_idx on private.demo_sessions (expires_at);
alter table private.demo_control enable row level security;
alter table private.demo_sessions enable row level security;
revoke all on private.demo_control, private.demo_sessions from public, anon, authenticated, service_role, dentassist_clinical_writer;
insert into private.demo_control default values;

create function private.demo_scope_allows(actor uuid, owner_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case when caller.actor_id is not null then
    caller.expires_at > statement_timestamp() and owner_id = actor
      and exists (select 1 from private.demo_control where singleton and enabled)
    else actor is not null and not exists (select 1 from private.demo_sessions d where d.actor_id = owner_id)
  end, false)
  from (select 1) base left join private.demo_sessions caller on caller.actor_id = actor;
$$;
revoke all on function private.demo_scope_allows(uuid, uuid) from public, anon, authenticated, service_role, dentassist_clinical_writer;

create function private.demo_visible_owner(owner_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.demo_scope_allows(auth.uid(), owner_id);
$$;
revoke all on function private.demo_visible_owner(uuid) from public, anon, authenticated, service_role;
grant execute on function private.demo_visible_owner(uuid) to authenticated;

create or replace function private.current_staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.is_active and private.demo_scope_allows(p.id, p.id);
$$;

create policy profiles_demo_scope on public.profiles as restrictive
  for select to authenticated using (private.demo_visible_owner(id));
create policy patients_demo_scope on public.patients as restrictive
  for select to authenticated using (private.demo_visible_owner(created_by));
create policy documents_demo_scope on public.documents as restrictive
  for select to authenticated using (exists (select 1 from public.patients p where p.id = documents.patient_id));
create policy workflows_demo_scope on public.workflows as restrictive
  for select to authenticated using (exists (select 1 from public.patients p where p.id = workflows.patient_id));
-- Results, reviews and runs already require a visible workflow. Audit also needs the boundary.
create policy audit_demo_scope on public.audit_logs as restrictive
  for select to authenticated using (private.demo_visible_owner(actor_id));

create function private.open_demo_workspace(actor uuid, persona text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  if persona is null or persona not in ('dentist', 'assistant', 'admin_staff', 'practice_admin')
    or not exists (select 1 from auth.users u where u.id = actor and u.is_anonymous)
    or not exists (select 1 from private.demo_control where singleton and enabled)
  then raise exception 'demo is unavailable' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(741204);
  if exists (select 1 from public.profiles p where p.id = actor) then
    if exists (
      select 1 from private.demo_sessions d join public.profiles p on p.id = d.actor_id
      where d.actor_id = actor and d.expires_at > statement_timestamp() and p.is_active and p.role = persona
    ) then return; end if;
    raise exception 'demo cannot be reassigned' using errcode = '42501';
  end if;
  if (select count(*) from private.demo_sessions d where d.expires_at > statement_timestamp()) >= 30
  then raise exception 'demo capacity reached' using errcode = 'DA001'; end if;
  select 'DEMO-P' || slot into code from pg_catalog.generate_series(900, 999) slot
  where not exists (select 1 from public.patients p where p.patient_code = 'DEMO-P' || slot)
  order by slot limit 1;
  if code is null then raise exception 'demo capacity reached' using errcode = 'DA001'; end if;
  insert into public.profiles(id, full_name, role) values (actor, 'Demo visitor', persona);
  insert into private.demo_sessions(actor_id, expires_at) values (actor, statement_timestamp() + interval '30 minutes');
  insert into public.patients(patient_code, display_name, created_by) values (code, 'Synthetic demo patient', actor);
end;
$$;
revoke all on function private.open_demo_workspace(uuid, text) from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.open_demo_workspace(uuid, text) to dentassist_clinical_writer;

create function private.assert_demo_writer_scope(actor uuid, category text, operation text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  demo boolean := exists (select 1 from private.demo_sessions s where s.actor_id = actor);
begin
  if not private.demo_scope_allows(actor, actor) then
    raise exception 'demo has expired' using errcode = '42501';
  end if;
  if exists (select 1 from public.patients p where p.id = (payload->>'patientId')::uuid
      and not private.demo_scope_allows(actor, p.created_by))
    or exists (select 1 from public.documents d join public.patients p on p.id = d.patient_id
      where d.id = (payload->>'documentId')::uuid and not private.demo_scope_allows(actor, p.created_by))
    or exists (select 1 from public.workflows w join public.patients p on p.id = w.patient_id
      where w.id = (payload->>'workflowId')::uuid and not private.demo_scope_allows(actor, p.created_by))
  then raise exception 'resource unavailable' using errcode = 'P0002'; end if;
  if not demo then return; end if;
  if operation in ('reserve','claim') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('demo:' || actor::text, 0));
    if (operation = 'reserve' and (select count(*) from public.documents where uploaded_by = actor) >= 6)
      or (operation = 'claim' and not exists (select 1 from public.workflows w
        where w.created_by = actor and w.workflow_type = category and w.idempotency_key = payload->>'idempotencyKey')
        and (select count(*) from public.workflows where created_by = actor and workflow_type = category) >= 2)
    then raise exception 'demo operation limit reached' using errcode = 'DA001'; end if;
  end if;
  if operation = 'start_run' and payload->>'provider' is distinct from 'mock' then
    raise exception 'demo requires mock generation' using errcode = '42501';
  end if;
  if operation = 'claim' and payload->>'documentId' is null then
    raise exception 'demo requires a fixture source' using errcode = '42501';
  end if;
  if operation = 'reserve' and not coalesce(
    (category = 'clinical' and payload->>'filename' = 'clinical-001.txt' and payload->>'sizeBytes' = '182'
      and payload->>'checksum' = '73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a')
    or (category = 'insurance' and payload->>'filename' = 'cedar.pdf' and payload->>'sizeBytes' = '1411'
      and payload->>'checksum' = '740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d'), false)
  then raise exception 'demo requires an approved fixture' using errcode = '42501'; end if;
end;
$$;
revoke all on function private.assert_demo_writer_scope(uuid, text, text, jsonb) from public, anon, authenticated, service_role, dentassist_clinical_writer;

alter function private.clinical_write(uuid, text, jsonb) rename to clinical_write_unscoped;
revoke execute on function private.clinical_write_unscoped(uuid, text, jsonb)
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
create function private.clinical_write(actor uuid, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_demo_writer_scope(actor, 'clinical', operation, payload);
  return private.clinical_write_unscoped(actor, operation, payload);
end;
$$;
revoke all on function private.clinical_write(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.clinical_write(uuid, text, jsonb) to dentassist_clinical_writer;

alter function private.insurance_write(uuid, text, jsonb) rename to insurance_write_unscoped;
revoke execute on function private.insurance_write_unscoped(uuid, text, jsonb)
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
create function private.insurance_write(actor uuid, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_demo_writer_scope(actor, 'insurance', operation, payload);
  return private.insurance_write_unscoped(actor, operation, payload);
end;
$$;
revoke all on function private.insurance_write(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.insurance_write(uuid, text, jsonb) to dentassist_clinical_writer;

alter function private.mutate_review(text, uuid, jsonb) rename to mutate_review_unscoped;
revoke execute on function private.mutate_review_unscoped(text, uuid, jsonb)
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
create function private.mutate_review(category text, result_id uuid, request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  role_name text := private.current_staff_role();
  owner_id uuid;
  original jsonb;
  demo boolean := exists (select 1 from private.demo_sessions s where s.actor_id = actor);
begin
  if not coalesce(
    (category = 'clinical' and role_name = 'dentist')
    or (category = 'insurance' and role_name in ('admin_staff','practice_admin')), false)
  then raise exception 'review forbidden' using errcode = '42501'; end if;
  if category = 'clinical' then
    select p.created_by, n.generated_note - 'requiresReview' into owner_id, original
    from public.clinical_notes n join public.workflows w on w.id = n.workflow_id
    join public.patients p on p.id = w.patient_id where n.id = result_id;
  else
    select p.created_by, n.extracted_data - array['schemaVersion','parserVersion','normalizationVersion','missingFields']
      into owner_id, original from public.insurance_records n join public.workflows w on w.id = n.workflow_id
      join public.patients p on p.id = w.patient_id where n.id = result_id;
  end if;
  if not found or not private.demo_scope_allows(actor, owner_id) then
    raise exception 'review record unavailable' using errcode = 'P0002';
  end if;
  if demo then
    if request ? 'intent' then
      if request->>'correctionReason' is distinct from 'Compared the synthetic fixture with the draft.'
        or not coalesce(request->'payload' in (original, original || case category
          when 'clinical' then '{"plan":[]}'::jsonb else '{"exclusions":[]}'::jsonb end), false)
      then raise exception 'demo accepts only fixture corrections' using errcode = '22023'; end if;
    elsif request ? 'comment' and request->>'comment' is distinct from 'Reviewed the synthetic fixture.' then
      raise exception 'demo accepts only fixture comments' using errcode = '22023';
    end if;
  end if;
  return private.mutate_review_unscoped(category, result_id, request);
end;
$$;
revoke all on function private.mutate_review(text, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.mutate_review(text, uuid, jsonb) to authenticated;
-- Rebind explicitly so the facade always invokes the new scope check.
create or replace function public.mutate_review(category text, result_id uuid, request jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.mutate_review(category, result_id, request);
$$;

-- Keep normal append-only protection. Only the owner-operated expiry sweep can delete a
-- marked demo's own history. The marker is set inside the sweep transaction.
create or replace function private.reject_append_only_change() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  expired_actor uuid;
  author uuid;
begin
  if tg_op = 'DELETE' and current_user = (
    select pg_catalog.pg_get_userbyid(c.relowner) from pg_catalog.pg_class c where c.oid = tg_relid
  ) then
    expired_actor := nullif(pg_catalog.current_setting('dentassist.purge_demo_actor', true), '')::uuid;
    if expired_actor is not null and exists (select 1 from private.demo_sessions d where d.actor_id = expired_actor
        and d.expires_at <= statement_timestamp() - interval '1 hour') then
      if tg_table_name = 'reviews' then
        select p.created_by into author from public.workflows w join public.patients p on p.id = w.patient_id
          where w.id = old.workflow_id;
      else
        author := old.actor_id;
      end if;
      if author = expired_actor then return old; end if;
    end if;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create function private.purge_expired_demos(target uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  visitor record;
  removed integer := 0;
begin
  for visitor in
    select d.actor_id, u.is_anonymous from private.demo_sessions d join auth.users u on u.id = d.actor_id
    where (target is null or d.actor_id = target) and d.expires_at <= statement_timestamp() - interval '1 hour'
    order by d.expires_at limit 10 for update of d skip locked
  loop
    perform pg_catalog.set_config('dentassist.purge_demo_actor', visitor.actor_id::text, true);
    delete from public.audit_logs where actor_id = visitor.actor_id;
    delete from public.reviews r using public.workflows w where r.workflow_id = w.id and w.created_by = visitor.actor_id;
    delete from public.ai_runs where requested_by = visitor.actor_id;
    delete from public.clinical_notes n using public.workflows w where n.workflow_id = w.id and w.created_by = visitor.actor_id;
    delete from public.insurance_records n using public.workflows w where n.workflow_id = w.id and w.created_by = visitor.actor_id;
    delete from public.workflows where created_by = visitor.actor_id;
    delete from public.documents where uploaded_by = visitor.actor_id;
    delete from public.patients where created_by = visitor.actor_id;
    delete from private.resource_quotas where subject = visitor.actor_id::text;
    if visitor.is_anonymous then
      delete from auth.users where id = visitor.actor_id and is_anonymous;
    else
      delete from public.profiles where id = visitor.actor_id;
    end if;
    removed := removed + 1;
  end loop;
  perform pg_catalog.set_config('dentassist.purge_demo_actor', '', true);
  return removed;
end;
$$;
revoke all on function private.purge_expired_demos(uuid) from public, anon, authenticated, service_role, dentassist_clinical_writer;

create function private.demo_fixture_source(actor uuid, category text, patient uuid, fixture jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  reserved jsonb;
  source_type text := case category when 'clinical' then 'clinical_transcript' when 'insurance' then 'insurance_pdf' end;
begin
  if source_type is null or not exists (select 1 from private.demo_sessions d where d.actor_id = actor)
    or not exists (select 1 from public.patients p where p.id = patient and p.created_by = actor and private.demo_scope_allows(actor, p.created_by))
    or not exists (select 1 from public.profiles p where p.id = actor and p.is_active and
      (category = 'clinical' and p.role in ('dentist','assistant','practice_admin')
        or category = 'insurance' and p.role in ('admin_staff','practice_admin')))
  then raise exception 'fixture unavailable' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('demo:' || actor::text, 0));
  select d.id into existing_id from public.documents d
    where d.patient_id = patient and d.document_type = source_type and d.upload_status = 'verified'
      and d.storage_mode = 'mock' and d.checksum = fixture->>'checksum' limit 1;
  if found then return existing_id; end if;
  fixture := fixture || pg_catalog.jsonb_build_object('patientId', patient, 'storageMode', 'mock');
  if category = 'clinical' then
    reserved := private.clinical_write(actor, 'reserve', fixture);
    perform private.clinical_write(actor, 'verify', pg_catalog.jsonb_build_object('documentId', reserved->>'id',
      'storageMode', 'mock', 'version', 'fixture-' || (fixture->>'checksum')));
  else
    reserved := private.insurance_write(actor, 'reserve', fixture);
    perform private.insurance_write(actor, 'verify', pg_catalog.jsonb_build_object('documentId', reserved->>'id',
      'storageMode', 'mock', 'version', 'fixture-' || (fixture->>'checksum')));
  end if;
  return (reserved->>'id')::uuid;
end;
$$;
revoke all on function private.demo_fixture_source(uuid, text, uuid, jsonb) from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.demo_fixture_source(uuid, text, uuid, jsonb) to dentassist_clinical_writer;
