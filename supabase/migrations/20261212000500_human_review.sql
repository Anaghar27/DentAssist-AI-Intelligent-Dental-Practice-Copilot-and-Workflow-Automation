-- Keep decisions and corrections in the existing append-only, workflow-scoped history.
alter table public.reviews
  alter column decision drop not null,
  add column edit_intent text check (edit_intent in ('save', 'resubmit')),
  add column correction_reason text check (char_length(correction_reason) between 1 and 4000),
  add constraint reviews_event_shape check (
    (decision is not null and edit_intent is null and correction_reason is null)
    or (decision is null and edit_intent is not null and correction_reason is not null and comment is null)
  );

create unique index reviews_workflow_version_uidx on public.reviews (workflow_id, resulting_version);
create index workflows_review_queue_idx on public.workflows (workflow_type, status, updated_at desc, id desc);
create index audit_logs_recent_idx on public.audit_logs (created_at desc, id desc);

create function private.guard_original_review_warnings() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.validation_warnings is distinct from old.validation_warnings then
    raise exception 'original warnings are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_original_review_warnings() from public, anon, authenticated, service_role;
create trigger clinical_original_review_warnings before update on public.clinical_notes
  for each row execute function private.guard_original_review_warnings();
create trigger insurance_original_review_warnings before update on public.insurance_records
  for each row execute function private.guard_original_review_warnings();

-- M3 froze the whole insurance row. Retain the original-row guard and permit only a
-- corrected payload that matches the edit event already written in the same transaction.
create or replace function private.guard_insurance_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.extracted_data->>'schemaVersion' = 'insurance-v1'
    and (new.id, new.workflow_id, new.extracted_data, new.field_evidence, new.validation_warnings, new.created_at)
      is distinct from (old.id, old.workflow_id, old.extracted_data, old.field_evidence, old.validation_warnings, old.created_at)
  then raise exception 'insurance drafts are immutable' using errcode = '42501'; end if;
  return new;
end;
$$;

create function private.guard_reviewed_payload() returns trigger
language plpgsql set search_path = '' as $$
declare
  field text := tg_argv[0];
  corrected jsonb := to_jsonb(new)->field;
begin
  if corrected is distinct from to_jsonb(old)->field and not exists (
    select 1 from public.reviews r join public.workflows w on w.id = r.workflow_id
    where w.id = old.workflow_id and r.resulting_version = w.version
      and r.edit_intent is not null and r.reviewer_id = auth.uid()
      and r.reviewed_snapshot = corrected
  ) then raise exception 'reviewed payload requires a matching edit event' using errcode = '42501'; end if;
  return new;
end;
$$;
revoke all on function private.guard_reviewed_payload() from public, anon, authenticated, service_role;
create trigger clinical_reviewed_payload before update of reviewed_note on public.clinical_notes
  for each row execute function private.guard_reviewed_payload('reviewed_note');
create trigger insurance_reviewed_payload before update of reviewed_data on public.insurance_records
  for each row execute function private.guard_reviewed_payload('reviewed_data');

-- SQL validates the same editable fields as the shared Zod schemas. Shape checks happen before
-- inspecting nested values so malformed direct RPC input cannot reach unguarded casts.
create function private.review_keys(value jsonb, keys text[]) returns boolean
language sql immutable strict set search_path = '' as $$
  select case when jsonb_typeof(value) = 'object'
    then value ?& keys and (value - keys) = '{}'::jsonb else false end;
$$;

create function private.review_text(value jsonb, max_length integer, nullable boolean) returns boolean
language sql immutable strict set search_path = '' as $$
  select case jsonb_typeof(value)
    when 'null' then nullable
    when 'string' then char_length(content) + regexp_count(content collate "C", $chars$[\U00010000-\U0010FFFF]$chars$)
      between 1 and max_length
      and content collate "C" !~ $trim$\A[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]|[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]\Z$trim$
    else false end
  from (select value #>> '{}' as content) as text_value;
$$;

create function private.review_text_list(value jsonb, max_items integer, max_length integer, nullable boolean) returns boolean
language sql immutable strict set search_path = '' as $$
  select case jsonb_typeof(value)
    when 'null' then nullable
    when 'array' then jsonb_array_length(value) <= max_items and not exists (
      select 1 from jsonb_array_elements(value) as item
      where not private.review_text(item, max_length, false)
    )
    else false end;
$$;

create function private.review_date(value jsonb) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  input text;
begin
  if value = 'null'::jsonb then return true; end if;
  input := value #>> '{}';
  if jsonb_typeof(value) <> 'string' or input !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  -- The ISO checker supports year 0000. Map it to the equivalent leap year for validation.
  perform (case when left(input, 4) = '0000' then '2000' || substr(input, 5) else input end)::date;
  return true;
exception when datetime_field_overflow or invalid_datetime_format then
  return false;
end;
$$;

create function private.review_payload_valid(category text, value jsonb) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  tier jsonb;
  field text;
  amount numeric;
begin
  if category = 'clinical' then
    return private.review_keys(value, array['subjective','objective','assessment','plan','missingInformation'])
      and private.review_keys(value->'subjective', array['chiefComplaint','duration'])
      and private.review_text(value#>'{subjective,chiefComplaint}', 600, true)
      and private.review_text(value#>'{subjective,duration}', 600, true)
      and private.review_text(value->'assessment', 600, true)
      and private.review_text_list(value->'objective', 20, 600, false)
      and private.review_text_list(value->'plan', 20, 600, false)
      and private.review_text_list(value->'missingInformation', 20, 160, false);
  end if;
  if category <> 'insurance' or not private.review_keys(value, array[
    'provider','planName','memberName','memberId','groupNumber','planType','otherPlanTypeLabel','effectiveDate',
    'benefitPeriod','currency','inNetwork','outOfNetwork','waitingPeriod','frequencyLimits','exclusions'
  ]) then return false; end if;
  if not private.review_keys(value->'benefitPeriod', array['start','end'])
    or not private.review_date(value#>'{benefitPeriod,start}') or not private.review_date(value#>'{benefitPeriod,end}')
    or not private.review_date(value->'effectiveDate')
    or (value#>>'{benefitPeriod,start}') collate "C" > (value#>>'{benefitPeriod,end}') collate "C"
    or (value->'planType' <> 'null'::jsonb and (value->>'planType') not in ('PPO','HMO','EPO','indemnity','other'))
    or ((value->'planType' = '"other"'::jsonb) <> (value->'otherPlanTypeLabel' <> 'null'::jsonb))
    or (value->'currency' <> 'null'::jsonb and
      (jsonb_typeof(value->'currency') <> 'string' or (value->>'currency') !~ '^[A-Z]{3}$'))
    or not private.review_text_list(value->'frequencyLimits', 12, 300, true)
    or not private.review_text_list(value->'exclusions', 12, 300, true)
  then return false; end if;

  foreach field in array array['provider','planName','memberName','memberId','groupNumber','otherPlanTypeLabel','waitingPeriod'] loop
    if not private.review_text(value->field, 300, true) then return false; end if;
  end loop;
  foreach tier in array array[value->'inNetwork', value->'outOfNetwork'] loop
    if not private.review_keys(tier, array['annualMaximumCents','individualDeductibleCents','familyDeductibleCents',
      'preventivePct','basicPct','majorPct','orthodonticPct']) then return false; end if;
    foreach field in array array['annualMaximumCents','individualDeductibleCents','familyDeductibleCents',
      'preventivePct','basicPct','majorPct','orthodonticPct'] loop
      if tier->field = 'null'::jsonb then continue; end if;
      if jsonb_typeof(tier->field) <> 'number' then return false; end if;
      amount := (tier->>field)::numeric;
      if amount < 0 or (case when right(field, 3) = 'Pct' then amount > 100
        else amount > 9007199254740991 or trunc(amount) <> amount end)
      then return false; end if;
    end loop;
  end loop;
  return true;
end;
$$;

revoke all on function private.review_keys(jsonb, text[]), private.review_text(jsonb, integer, boolean),
  private.review_text_list(jsonb, integer, integer, boolean), private.review_date(jsonb),
  private.review_payload_valid(text, jsonb) from public, anon, authenticated, service_role;

create function private.mutate_review(category text, result_id uuid, request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  flow public.workflows%rowtype;
  original jsonb;
  corrected jsonb;
  warnings jsonb;
  effective jsonb;
  acknowledgments jsonb;
  requested_version numeric;
  action text;
  next_status text;
  rationale text;
  is_edit boolean;
  changed_fields integer;
begin
  select p.role into actor_role from public.profiles p where p.id = actor and p.is_active for share;
  if actor_role is null or not coalesce(
    (category = 'clinical' and actor_role = 'dentist') or
    (category = 'insurance' and actor_role in ('admin_staff', 'practice_admin')), false)
  then
    raise exception 'review forbidden' using errcode = '42501';
  end if;

  is_edit := coalesce(request ? 'intent', false);
  if jsonb_typeof(request) is distinct from 'object'
    or not (request ? 'expectedVersion') or jsonb_typeof(request->'expectedVersion') is distinct from 'number'
    or (is_edit and not private.review_keys(request, array['expectedVersion','intent','payload','correctionReason']))
    or (not is_edit and (not (request ? 'decision')
      or request - array['expectedVersion','decision','comment','acknowledgedWarnings'] <> '{}'::jsonb))
  then raise exception 'invalid review request' using errcode = '22023'; end if;
  requested_version := (request->>'expectedVersion')::numeric;
  if requested_version < 1 or requested_version > 2147483647 or trunc(requested_version) <> requested_version
  then raise exception 'invalid review version' using errcode = '22023'; end if;
  action := case when is_edit then request->>'intent' else request->>'decision' end;
  if action is null or (is_edit and action not in ('save','resubmit'))
    or (not is_edit and action not in ('approve','reject','request_revision'))
  then raise exception 'invalid review action' using errcode = '22023'; end if;

  if is_edit then
    if private.review_text(request->'correctionReason', 4000, false) is not true
      or private.review_payload_valid(category, request->'payload') is not true
    then raise exception 'invalid correction' using errcode = '22023'; end if;
    rationale := request->>'correctionReason';
  else
    if (action <> 'approve' or request ? 'comment') and private.review_text(request->'comment', 4000, false) is not true
    then raise exception 'invalid decision reason' using errcode = '22023'; end if;
    rationale := request->>'comment';
    acknowledgments := coalesce(request->'acknowledgedWarnings', '[]'::jsonb);
    if not private.review_text_list(acknowledgments, 30, 40, false)
    then raise exception 'invalid warning acknowledgments' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements_text(acknowledgments) as code where code !~ '^[A-Z_]+$')
      or (select count(distinct code) from jsonb_array_elements_text(acknowledgments) as code) <> jsonb_array_length(acknowledgments)
    then raise exception 'invalid warning acknowledgments' using errcode = '22023'; end if;
  end if;

  select w.* into flow from public.workflows w
    join public.patients p on p.id = w.patient_id and p.is_synthetic
    where w.workflow_type = category and
      ((category = 'clinical' and exists (select 1 from public.clinical_notes n where n.id = result_id and n.workflow_id = w.id))
      or (category = 'insurance' and exists (select 1 from public.insurance_records i where i.id = result_id and i.workflow_id = w.id)))
    for update of w;
  if not found then raise exception 'review record unavailable' using errcode = 'P0002'; end if;
  if flow.version <> requested_version then raise exception 'stale review version' using errcode = '55000'; end if;

  next_status := case
    when action = 'save' and flow.status in ('pending_review','needs_revision') then flow.status
    when action = 'resubmit' and flow.status = 'needs_revision' then 'pending_review'
    when action = 'approve' and flow.status = 'pending_review' then 'approved'
    when action = 'reject' and flow.status = 'pending_review' then 'rejected'
    when action = 'request_revision' and flow.status = 'pending_review' then 'needs_revision'
  end;
  if next_status is null or flow.version = 2147483647
  then raise exception 'invalid review transition' using errcode = '55000'; end if;

  if not exists (
    select 1 from public.documents d where d.id = flow.document_id and d.patient_id = flow.patient_id
      and d.document_type = flow.document_type and d.upload_status = 'verified' and d.verified_at is not null
      and d.storage_mode in ('mock','s3') and nullif(d.object_version, '') is not null
  ) then raise exception 'verified source binding required' using errcode = '22023'; end if;

  if category = 'clinical' then
    select n.generated_note - 'requiresReview', n.reviewed_note, n.validation_warnings
      into original, corrected, warnings from public.clinical_notes n where n.id = result_id;
  else
    select i.extracted_data - array['schemaVersion','parserVersion','normalizationVersion','missingFields'],
      i.reviewed_data, i.validation_warnings
      into original, corrected, warnings from public.insurance_records i where i.id = result_id;
  end if;
  effective := case when is_edit then request->'payload' else coalesce(corrected, original) end;
  if action = 'approve' then
    if private.review_payload_valid(category, effective) is not true then
      raise exception 'correct the saved payload before approval' using errcode = '22023';
    end if;
    if category = 'insurance' and (effective->>'memberId' is null or effective->>'groupNumber' is null
      or not exists (select 1 from public.insurance_records i where i.id = result_id
        and i.extracted_data->>'normalizationVersion' = 'pdf-lines-nfkc-v2'))
    then raise exception 'unresolved insurance source or identifiers' using errcode = '22023'; end if;

    if exists (
      select 1 from jsonb_array_elements(warnings) as warning
      where case when warning->>'severity' = 'blocking' then
        not (category = 'insurance' and warning->>'code' = 'MISSING_IDENTIFIER'
          and warning->>'fieldPath' in ('memberId','groupNumber')
          and effective->>(warning->>'fieldPath') is not null
          and (effective->(warning->>'fieldPath')) is distinct from (original->(warning->>'fieldPath')))
        else not coalesce(acknowledgments ? (warning->>'code'), false)
      end is not false
    ) or exists (
      select 1 from jsonb_array_elements_text(acknowledgments) as code
      where not exists (select 1 from jsonb_array_elements(warnings) w
        where w->>'code' = code and w->>'severity' is distinct from 'blocking')
    ) then raise exception 'review warnings unresolved or unacknowledged' using errcode = '22023'; end if;
  end if;

  select count(*) into changed_fields from jsonb_object_keys(effective) as key
    where effective->key is distinct from coalesce(corrected, original)->key;
  update public.workflows set version = flow.version + 1, status = next_status where id = flow.id;

  insert into public.reviews (workflow_id, reviewer_id, decision, comment, edit_intent, correction_reason,
    previous_version, resulting_version, reviewed_snapshot)
  values (flow.id, actor, case when not is_edit then action end, case when not is_edit then rationale end,
    case when is_edit then action end, case when is_edit then rationale end,
    flow.version, flow.version + 1, effective);
  if is_edit then
    if category = 'clinical' then
      update public.clinical_notes set reviewed_note = effective where id = result_id;
    else
      update public.insurance_records set reviewed_data = effective where id = result_id;
    end if;
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, previous_version, new_version, metadata)
  values (actor, case action when 'save' then 'review.edited' when 'resubmit' then 'review.resubmitted'
      when 'approve' then 'review.approved' when 'reject' then 'review.rejected'
      else 'review.revision_requested' end,
    'workflow', flow.id, flow.version, flow.version + 1,
    jsonb_build_object('workflow_type', category, 'status', next_status, 'changed_fields_count', changed_fields));

  return jsonb_build_object('id', result_id, 'status', next_status, 'version', flow.version + 1);
end;
$$;

-- PostgREST exposes only the invoker facade. Identity comes from the Supabase JWT verified
-- upstream, and the definer independently checks it, including under direct authenticated RPC.
create function public.mutate_review(category text, result_id uuid, request jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.mutate_review(category, result_id, request);
$$;
revoke all on function private.mutate_review(text, uuid, jsonb), public.mutate_review(text, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.mutate_review(text, uuid, jsonb), public.mutate_review(text, uuid, jsonb)
  to authenticated;

-- Single RLS-scoped read for exact counts and consistent activity. Project only safe columns.
create function public.review_dashboard_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with visible as materialized (
    select w.id, w.workflow_type, w.status, w.version, w.created_at, w.updated_at, w.document_id, p.patient_code,
      coalesce(n.id, i.id) as result_id, d.upload_status
    from public.workflows w join public.patients p on p.id = w.patient_id and p.is_synthetic
    join public.documents d on d.id = w.document_id
    left join public.clinical_notes n on n.workflow_id = w.id
    left join public.insurance_records i on i.workflow_id = w.id
  ), visible_reviews as materialized (
    select r.id, r.workflow_id, r.created_at, r.resulting_version, coalesce(r.decision, r.edit_intent) as action
    from public.reviews r join visible v on v.id = r.workflow_id and r.resulting_version <= v.version
  ), events as (
    select w.id, w.result_id as "resultId", w.workflow_type as type, w.patient_code as "patientCode",
      w.id as "eventId", w.updated_at as "eventAt", w.status, w.version, null::text as action
    from visible w
    where not exists (select 1 from visible_reviews r where r.workflow_id = w.id and r.resulting_version = w.version)
    union all
    select w.id, w.result_id, w.workflow_type, w.patient_code,
      r.id, r.created_at, w.status, r.resulting_version, r.action
    from visible_reviews r join visible w on w.id = r.workflow_id
  ), latest as (
    select * from events order by "eventAt" desc, "eventId" desc limit 10
  )
  select jsonb_build_object(
    'documentsProcessed', count(distinct document_id) filter (where upload_status = 'verified' and result_id is not null
      and status in ('pending_review','needs_revision','approved','rejected')),
    'pendingReviews', count(*) filter (where status = 'pending_review'),
    'needsRevision', count(*) filter (where status = 'needs_revision'),
    'approvedOutputs', count(*) filter (where status = 'approved' and result_id is not null and exists (
      select 1 from public.reviews r where r.workflow_id = visible.id and r.decision = 'approve'
        and r.resulting_version = visible.version)),
    'failures', count(*) filter (where status = 'failed'),
    'activity', coalesce((select jsonb_agg(latest order by "eventAt" desc, "eventId" desc) from latest), '[]'::jsonb)
  ) from visible;
$$;
revoke all on function public.review_dashboard_stats() from public, anon, authenticated, service_role;
grant execute on function public.review_dashboard_stats() to authenticated;
