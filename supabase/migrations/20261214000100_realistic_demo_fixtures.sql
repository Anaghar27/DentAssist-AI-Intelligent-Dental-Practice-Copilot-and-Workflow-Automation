-- Keep both immutable fixture versions readable for existing workspaces.
create function private.is_demo_fixture(category text, fixture jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from (values
      ('clinical', 'clinical-001.txt', '182', '73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a'),
      ('insurance', 'cedar.pdf', '1411', '740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d'),
      ('clinical', 'bennett-consultation.txt', '1343', 'aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d'),
      ('insurance', 'cedar-harbor-benefits.pdf', '4162', '921eb83d3b3ac8b4e8e6f8d9c1dabee16775930803851915f52a6735cbe5dcfb')
    ) as allowed(kind, filename, bytes, checksum)
    where allowed.kind = category and allowed.filename = fixture->>'filename'
      and allowed.bytes = fixture->>'sizeBytes' and allowed.checksum = fixture->>'checksum'
  );
$$;
revoke all on function private.is_demo_fixture(text, jsonb)
  from public, anon, authenticated, service_role, dentassist_clinical_writer;

create or replace function private.open_demo_workspace(actor uuid, persona text) returns void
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
  insert into public.patients(patient_code, display_name, age_group, created_by) values (code, 'Maya Bennett', 'adult', actor);
end;
$$;
revoke all on function private.open_demo_workspace(uuid, text) from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.open_demo_workspace(uuid, text) to dentassist_clinical_writer;

create or replace function private.assert_demo_writer_scope(actor uuid, category text, operation text, payload jsonb) returns void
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
  if operation in ('reserve', 'verify', 'claim') and payload->>'storageMode' is distinct from 'mock'
  then raise exception 'demo requires mock storage' using errcode = '42501'; end if;
  if operation = 'verify' and not exists (
    select 1 from public.documents d where d.id = (payload->>'documentId')::uuid
      and payload->>'version' = 'fixture-' || d.checksum
  ) then raise exception 'demo requires the pinned fixture version' using errcode = '42501'; end if;
  if operation = 'reserve' and not private.is_demo_fixture(category, payload)
  then raise exception 'demo requires an approved fixture' using errcode = '42501'; end if;
end;
$$;
revoke all on function private.assert_demo_writer_scope(uuid, text, text, jsonb) from public, anon, authenticated, service_role, dentassist_clinical_writer;

create or replace function private.demo_fixture_source(actor uuid, category text, patient uuid, fixture jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  reserved jsonb;
  source_type text := case category when 'clinical' then 'clinical_transcript' when 'insurance' then 'insurance_pdf' end;
begin
  if not private.is_demo_fixture(category, fixture) or not exists (select 1 from private.demo_sessions d where d.actor_id = actor)
    or not exists (select 1 from public.patients p where p.id = patient and p.created_by = actor and private.demo_scope_allows(actor, p.created_by))
    or not exists (select 1 from public.profiles p where p.id = actor and p.is_active and
      (category = 'clinical' and p.role in ('dentist','assistant','practice_admin')
        or category = 'insurance' and p.role in ('admin_staff','practice_admin')))
  then raise exception 'fixture unavailable' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('demo:' || actor::text, 0));
  select d.id into existing_id from public.documents d
    where d.patient_id = patient and d.document_type = source_type and d.upload_status = 'verified'
      and d.uploaded_by = actor and d.storage_mode = 'mock'
      and d.original_filename = fixture->>'filename' and d.size_bytes::text = fixture->>'sizeBytes'
      and d.checksum = fixture->>'checksum' and d.object_version = 'fixture-' || (fixture->>'checksum')
    limit 1;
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
