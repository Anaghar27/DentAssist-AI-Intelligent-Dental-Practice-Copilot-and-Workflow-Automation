-- Extend the M2 managed-source invariant without modifying existing policies or migrations.
alter table public.documents drop constraint documents_managed_source_valid;
alter table public.documents add constraint documents_managed_source_valid check (
  storage_mode is null or (
    (
      (document_type = 'clinical_transcript' and object_key = 'clinical/' || id::text || '.txt'
        and mime_type = 'text/plain' and size_bytes between 1 and 1048576)
      or
      (document_type = 'insurance_pdf' and object_key = 'insurance/' || id::text || '.pdf'
        and mime_type = 'application/pdf' and size_bytes between 1 and 5242880)
    )
    and (case when upload_status = 'verified'
      then object_version is not null and object_version not in ('', 'null')
      else object_version is null end)
  )
);

alter table public.ai_runs add column schema_version text;

create function private.guard_insurance_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.extracted_data->>'schemaVersion' = 'insurance-v1' and new is distinct from old then
    raise exception 'insurance drafts are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_insurance_draft() from public, anon, authenticated;
create trigger insurance_records_guard_draft before update on public.insurance_records
for each row execute function private.guard_insurance_draft();

-- Only the existing restricted server writer can invoke insurance transitions.
create function private.insurance_write(actor uuid, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  doc public.documents%rowtype;
  flow public.workflows%rowtype;
  doc_id uuid;
  record_id uuid;
  subject_id uuid := (payload->>'patientId')::uuid;
  source_id uuid := (payload->>'documentId')::uuid;
  flow_id uuid := (payload->>'workflowId')::uuid;
begin
  if operation <> 'fail' and not exists (
    select 1 from public.profiles p where p.id = actor and p.is_active
      and p.role in ('admin_staff', 'practice_admin')
  ) then
    raise exception 'insurance role required' using errcode = '42501';
  end if;
  if subject_id is not null and not exists (
    select 1 from public.patients p where p.id = subject_id and p.is_synthetic
  ) then
    raise exception 'patient unavailable' using errcode = 'P0002';
  end if;

  if operation = 'claim' then
    if not exists (
      select 1 from public.documents d where d.id = source_id and d.patient_id = subject_id
        and d.document_type = 'insurance_pdf' and d.upload_status = 'verified'
        and d.storage_mode = payload->>'storageMode'
        and d.object_version = payload->>'version' and d.checksum = payload->>'checksum'
    ) then
      raise exception 'verified source unavailable' using errcode = 'P0002';
    end if;
    -- Serialize reservations for the same actor/key. External work runs after this transaction.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text || ':' || (payload->>'idempotencyKey'), 0));
    select * into flow from public.workflows w
      where w.created_by = actor and w.workflow_type = 'insurance'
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
      select n.id into record_id from public.insurance_records n where n.workflow_id = flow.id;
      return pg_catalog.jsonb_build_object('outcome', flow.status, 'recordId', record_id);
    end if;
  end if;

  if operation = 'reserve' then
    doc_id := pg_catalog.gen_random_uuid();
    insert into public.documents (id, patient_id, uploaded_by, document_type, original_filename,
      object_key, mime_type, size_bytes, checksum, storage_mode)
    values (doc_id, subject_id, actor, 'insurance_pdf', payload->>'filename',
      'insurance/' || doc_id::text || '.pdf', 'application/pdf', (payload->>'sizeBytes')::bigint,
      payload->>'checksum', payload->>'storageMode')
    returning * into doc;
    return pg_catalog.jsonb_build_object('id', doc.id, 'key', doc.object_key);
  end if;

  if operation = 'claim' then
    insert into public.workflows (patient_id, document_id, workflow_type, created_by, idempotency_key, request_hash)
    values (subject_id, source_id, 'insurance', actor, payload->>'idempotencyKey', payload->>'requestHash') returning id into flow_id;
    update public.workflows set status = 'processing', started_at = pg_catalog.now()
      where id = flow_id and status = 'submitted';
    if not found then
      raise exception 'processing claim unavailable' using errcode = '55000';
    end if;
    return pg_catalog.jsonb_build_object('outcome', 'claimed', 'workflowId', flow_id);
  end if;

  if operation in ('storage', 'verify', 'reject') then
    select * into doc from public.documents d
      where d.id = source_id and d.document_type = 'insurance_pdf' and d.storage_mode = payload->>'storageMode'
        and exists (select 1 from public.patients p where p.id = d.patient_id and p.is_synthetic)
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
    and w.workflow_type = 'insurance' and w.status = 'processing' for update;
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
    insert into public.ai_runs (workflow_id, requested_by, task_type, provider, model_id, prompt_version, schema_version, status)
      values (flow.id, actor, 'insurance_extraction', payload->>'provider', payload->>'model', payload->>'promptVersion', payload->>'schemaVersion', 'running');
    return '{}'::jsonb;
  end if;
  if operation not in ('succeed', 'fail') then
    raise exception 'unsupported operation' using errcode = '22023';
  end if;

  update public.ai_runs set
    status = case when operation = 'succeed' then 'succeeded' else 'failed' end,
    latency_ms = (payload->>'latencyMs')::integer,
    model_id = coalesce(payload->>'actualModel', model_id),
    input_tokens = (payload->>'inputTokens')::integer,
    output_tokens = (payload->>'outputTokens')::integer,
    error_code = payload->>'errorCode'
    where workflow_id = flow.id and requested_by = actor and status = 'running';
  if operation = 'succeed' then
    if not found then
      raise exception 'run missing' using errcode = '55000';
    end if;
    insert into public.insurance_records (workflow_id, extracted_data, field_evidence, validation_warnings)
      values (flow.id, payload->'draft', payload->'evidence', payload->'warnings') returning id into record_id;
  end if;
  update public.workflows set status = case when operation = 'succeed' then 'pending_review' else 'failed' end,
    error_code = payload->>'errorCode', completed_at = pg_catalog.now(),
    attempt_count = coalesce((payload->>'attempts')::integer, 0) where id = flow.id;
  return pg_catalog.jsonb_build_object('recordId', record_id);
end;
$$;
revoke all on function private.insurance_write(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.insurance_write(uuid, text, jsonb) to dentassist_clinical_writer;
