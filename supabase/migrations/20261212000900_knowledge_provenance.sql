-- Freeze the provenance of managed revisions, including chunks and vectors. Retire via is_active.
create function private.guard_knowledge_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'is_active') = (to_jsonb(old) - 'is_active') then return new; end if;
  raise exception 'managed knowledge revision is immutable' using errcode='42501';
end;
$$;
revoke all on function private.guard_knowledge_revision() from public, anon, authenticated, service_role;
create trigger immutable_knowledge_revision before update or delete on public.knowledge_sources
  for each row when (old.logical_key is not null) execute function private.guard_knowledge_revision();
create trigger immutable_knowledge_chunk before update or delete on public.knowledge_chunks
  for each row when (old.embedding_model is not null) execute function private.reject_append_only_change();

-- Telemetry from the constrained application writer, with no storage for prompts or replies.
create function private.record_knowledge_run(actor uuid, task text, provider_name text, model text, elapsed integer, succeeded boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles p where p.id=actor and p.is_active and private.demo_scope_allows(actor,actor)
    and (provider_name='mock' or not exists (select 1 from private.demo_sessions where actor_id=actor)) for share;
  if not found then raise exception 'knowledge unavailable' using errcode='42501'; end if;
  if task is null or task not in ('knowledge_embedding','knowledge_answer','education_draft')
    or provider_name is null or provider_name not in ('mock','openai') or model is null or model !~ '^[a-zA-Z0-9._:-]{1,120}$'
    or elapsed is null or elapsed not between 0 and 60000 or succeeded is null
  then raise exception 'invalid telemetry' using errcode='22023'; end if;
  insert into public.ai_runs(requested_by,task_type,provider,model_id,prompt_version,status,latency_ms,error_code)
    values(actor,task,provider_name,model,'m5-extractive-v1',case when succeeded then 'succeeded' else 'failed' end,
      elapsed,case when not succeeded then 'KNOWLEDGE_PROVIDER' end);
end;
$$;
revoke all on function private.record_knowledge_run(uuid,text,text,text,integer,boolean) from public, anon, authenticated, service_role;
grant execute on function private.record_knowledge_run(uuid,text,text,text,integer,boolean) to dentassist_clinical_writer;
