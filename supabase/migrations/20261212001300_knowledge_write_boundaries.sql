-- Preserve the existing M1 fixture inserts while preventing raw writes to managed M5 records.
revoke update, delete, truncate on public.knowledge_sources, public.knowledge_chunks, public.education_articles
  from service_role;

create function private.reject_managed_service_insert() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'service_role' then
    raise exception 'managed records require a restricted operation' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_managed_service_insert() from public, anon, authenticated, service_role, dentassist_clinical_writer;

create trigger managed_knowledge_source_ingress before insert on public.knowledge_sources
  for each row when (new.logical_key is not null) execute function private.reject_managed_service_insert();
create trigger managed_education_article_ingress before insert on public.education_articles
  for each row when (new.draft_key is not null or new.published_version is not null)
  execute function private.reject_managed_service_insert();

create function private.guard_knowledge_chunk_insert() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  revision public.knowledge_sources%rowtype;
begin
  if current_user = 'service_role' then
    -- Legacy fixtures have no logical key and remain writable by the seed script.
    if exists (select 1 from public.knowledge_sources where id = new.source_id and logical_key is not null) then
      raise exception 'managed records require a restricted operation' using errcode = '42501';
    end if;
    return new;
  end if;
  -- Serialize inserts with activation and retirement of the source.
  select * into revision from public.knowledge_sources where id = new.source_id for share;
  if revision.logical_key is not null then
    if revision.is_active or revision.retired_at is not null then
      raise exception 'managed knowledge revision is sealed' using errcode = '42501';
    end if;
    if new.embedding_model is distinct from revision.embedding_space or new.embedding is null
      or not (extensions.vector_norm(new.embedding) > 0 and extensions.vector_norm(new.embedding) < 'Infinity'::double precision)
    then
      raise exception 'invalid managed chunk embedding' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_knowledge_chunk_insert() from public, anon, authenticated, service_role, dentassist_clinical_writer;
create trigger managed_knowledge_chunk_ingress before insert on public.knowledge_chunks
  for each row execute function private.guard_knowledge_chunk_insert();
