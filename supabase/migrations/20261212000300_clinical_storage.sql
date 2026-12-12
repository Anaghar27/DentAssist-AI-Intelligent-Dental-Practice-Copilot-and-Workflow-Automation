-- M2 preserves M1 row policies and assigns trusted writes to an isolated database identity.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'dentassist_clinical_writer') then
    create role dentassist_clinical_writer nologin;
  end if;
end;
$$;
grant usage on schema private to dentassist_clinical_writer;

alter table public.documents add column storage_mode text
  check (storage_mode in ('mock', 's3'));
alter table public.documents add constraint documents_managed_source_valid check (
  storage_mode is null or (
    document_type = 'clinical_transcript'
    and object_key = 'clinical/' || id::text || '.txt'
    and mime_type = 'text/plain'
    and size_bytes between 1 and 1048576
    and (case when upload_status = 'verified'
      then object_version is not null and object_version not in ('', 'null')
      else object_version is null end)
  )
);

-- Keep the original row policy and access to safe columns. Storage coordinates stay private.
revoke select on public.documents from authenticated;
grant select (id, patient_id, uploaded_by, document_type, original_filename, mime_type,
  size_bytes, checksum, upload_status, created_at, verified_at, storage_mode)
  on public.documents to authenticated;

create function private.guard_managed_document() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.storage_mode is null and new.storage_mode is null then
    return new;
  end if;
  if new.id is distinct from old.id
    or new.patient_id is distinct from old.patient_id
    or new.uploaded_by is distinct from old.uploaded_by
    or new.document_type is distinct from old.document_type
    or new.original_filename is distinct from old.original_filename
    or new.storage_mode is distinct from old.storage_mode
    or new.object_key is distinct from old.object_key
    or new.checksum is distinct from old.checksum
    or new.mime_type is distinct from old.mime_type
    or new.size_bytes is distinct from old.size_bytes
    or new.created_at is distinct from old.created_at
    or (old.upload_status <> 'pending' and
      (new.upload_status, new.object_version, new.verified_at) is distinct from
      (old.upload_status, old.object_version, old.verified_at))
  then
    raise exception 'managed source metadata is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_managed_document() from public, anon, authenticated;
create trigger documents_guard_managed before update on public.documents
for each row execute function private.guard_managed_document();

-- The app obtains actor from verified Auth and first performs user-scoped resource reads.
-- SQL repeats the active role and ownership/relationship checks for trusted transitions.
create function private.clinical_write(actor uuid, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  doc public.documents%rowtype;
  flow public.workflows%rowtype;
  doc_id uuid;
  note_id uuid;
  subject_id uuid := (payload->>'patientId')::uuid;
  source_id uuid := (payload->>'documentId')::uuid;
  flow_id uuid := (payload->>'workflowId')::uuid;
begin
  if operation <> 'fail' and not exists (
    select 1 from public.profiles p where p.id = actor and p.is_active
      and p.role in ('dentist', 'assistant', 'practice_admin')
  ) then
    raise exception 'clinical role required' using errcode = '42501';
  end if;
  if subject_id is not null and not exists (
    select 1 from public.patients p where p.id = subject_id and p.is_synthetic
  ) then
    raise exception 'patient unavailable' using errcode = 'P0002';
  end if;

  if operation = 'claim' then
    -- Serialize reservations for the same actor/key. External work runs after this transaction.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text || ':' || (payload->>'idempotencyKey'), 0));
    select * into flow from public.workflows w
      where w.created_by = actor and w.workflow_type = 'clinical'
      and w.idempotency_key = payload->>'idempotencyKey' for update;
    if found then
      if flow.request_hash <> payload->>'requestHash' then
        return pg_catalog.jsonb_build_object('outcome', 'different');
      end if;
      if flow.status = 'processing' and flow.started_at < pg_catalog.now() - interval '5 minutes' then
        update public.workflows set status = 'failed', error_code = 'TIMEOUT', completed_at = pg_catalog.now() where id = flow.id;
        update public.ai_runs set status = 'failed', error_code = 'TIMEOUT'
          where workflow_id = flow.id and status = 'running';
        flow.status := 'failed';
      end if;
      select n.id into note_id from public.clinical_notes n where n.workflow_id = flow.id;
      return pg_catalog.jsonb_build_object('outcome', flow.status, 'noteId', note_id);
    end if;
    if source_id is not null and not exists (
      select 1 from public.documents d where d.id = source_id and d.patient_id = subject_id
        and d.document_type = 'clinical_transcript' and d.upload_status = 'verified'
        and d.storage_mode = payload->>'storageMode'
    ) then
      raise exception 'verified source unavailable' using errcode = 'P0002';
    end if;
  end if;

  if operation = 'reserve' or (operation = 'claim' and source_id is null) then
    doc_id := pg_catalog.gen_random_uuid();
    insert into public.documents (id, patient_id, uploaded_by, document_type, original_filename,
      object_key, mime_type, size_bytes, checksum, storage_mode)
    values (doc_id, subject_id, actor, 'clinical_transcript', payload->>'filename',
      'clinical/' || doc_id::text || '.txt', 'text/plain', (payload->>'sizeBytes')::bigint,
      payload->>'checksum', payload->>'storageMode')
    returning * into doc;
    source_id := doc.id;
    if operation = 'reserve' then
      return pg_catalog.jsonb_build_object('id', doc.id, 'key', doc.object_key);
    end if;
  end if;

  if operation = 'claim' then
    insert into public.workflows (patient_id, document_id, workflow_type, created_by, idempotency_key, request_hash)
    values (subject_id, source_id, 'clinical', actor, payload->>'idempotencyKey', payload->>'requestHash') returning id into flow_id;
    update public.workflows set status = 'processing', started_at = pg_catalog.now()
      where id = flow_id and status = 'submitted';
    if not found then
      raise exception 'processing claim unavailable' using errcode = '55000';
    end if;
    return pg_catalog.jsonb_build_object('outcome', 'claimed', 'workflowId', flow_id, 'documentId', source_id, 'key', doc.object_key);
  end if;

  if operation in ('storage', 'verify', 'reject') then
    select * into doc from public.documents d
      where d.id = source_id and d.document_type = 'clinical_transcript' and d.storage_mode = payload->>'storageMode'
      for update;
    if not found or ((operation <> 'storage' or doc.upload_status <> 'verified') and doc.uploaded_by <> actor) then
      raise exception 'source unavailable' using errcode = 'P0002';
    end if;
    if operation = 'verify' and doc.upload_status = 'pending' then
      update public.documents set object_version = payload->>'version', upload_status = 'verified',
        verified_at = pg_catalog.now() where id = doc.id returning * into doc;
    elsif operation = 'reject' and doc.upload_status = 'pending' then
      update public.documents set upload_status = 'rejected' where id = doc.id returning * into doc;
    end if;
    return pg_catalog.jsonb_build_object('id', doc.id, 'key', doc.object_key, 'version', doc.object_version,
      'uploadStatus', doc.upload_status, 'sizeBytes', doc.size_bytes, 'checksum', doc.checksum);
  end if;

  select * into flow from public.workflows w where w.id = flow_id and w.created_by = actor
    and w.workflow_type = 'clinical' and w.status = 'processing' for update;
  if not found then
    raise exception 'processing claim unavailable' using errcode = '55000';
  end if;
  if operation = 'start_run' then
    if not exists (
      select 1 from public.documents d where d.id = flow.document_id
        and d.upload_status = 'verified' and d.storage_mode is not null
    ) or exists (select 1 from public.ai_runs r where r.workflow_id = flow.id) then
      raise exception 'run cannot be started' using errcode = '55000';
    end if;
    insert into public.ai_runs (workflow_id, requested_by, task_type, provider, model_id, prompt_version, status)
      values (flow.id, actor, 'clinical_soap', payload->>'provider', payload->>'model', payload->>'promptVersion', 'running');
    return '{}'::jsonb;
  end if;
  if operation not in ('succeed', 'fail') then
    raise exception 'unsupported operation' using errcode = '22023';
  end if;

  update public.ai_runs set
    status = case when operation = 'succeed' then 'succeeded' else 'failed' end,
    latency_ms = (payload->>'latencyMs')::integer,
    input_tokens = (payload->>'inputTokens')::integer,
    output_tokens = (payload->>'outputTokens')::integer,
    error_code = payload->>'errorCode'
    where workflow_id = flow.id and requested_by = actor and status = 'running';
  if operation = 'succeed' then
    if not found then
      raise exception 'run missing' using errcode = '55000';
    end if;
    insert into public.clinical_notes (workflow_id, generated_note, source_evidence, validation_warnings)
      values (flow.id, payload->'note', payload->'evidence', payload->'warnings') returning id into note_id;
  end if;
  update public.workflows set status = case when operation = 'succeed' then 'pending_review' else 'failed' end,
    error_code = payload->>'errorCode', completed_at = pg_catalog.now(),
    attempt_count = coalesce((payload->>'attempts')::integer, 0) where id = flow.id;
  return pg_catalog.jsonb_build_object('noteId', note_id);
end;
$$;
revoke all on function private.clinical_write(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.clinical_write(uuid, text, jsonb) to dentassist_clinical_writer;
