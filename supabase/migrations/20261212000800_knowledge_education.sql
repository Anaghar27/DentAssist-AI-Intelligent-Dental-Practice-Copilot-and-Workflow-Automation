-- Existing source rows become immutable revision/embedding-space records. Only activation changes.
alter table public.knowledge_sources
  add column logical_key text,
  add column revision_digest text,
  add column source_revision integer,
  add column embedding_space text,
  add column reuse_basis text,
  add column category text,
  add column language text;
create unique index knowledge_revision_identity on public.knowledge_sources (logical_key, revision_digest, embedding_space);
create unique index knowledge_active_revision on public.knowledge_sources (logical_key, embedding_space) where is_active and logical_key is not null;
create index knowledge_chunk_embedding_cache on public.knowledge_chunks (checksum, embedding_model);

create function private.knowledge_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.current_staff_role() is not null
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    and not exists (select 1 from private.demo_sessions where actor_id = auth.uid());
$$;
revoke all on function private.knowledge_staff() from public, anon, authenticated, service_role;

create function private.match_knowledge(query_vector extensions.vector, space text, public_only boolean, result_limit integer)
returns table (chunk_id uuid, source_id uuid, source_key text, source_revision integer, title text, section text,
  source_url text, publisher text, retrieved_at timestamptz, audience text, content text, similarity double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.knowledge_staff() then raise exception 'knowledge unavailable' using errcode = '42501'; end if;
  if query_vector is null or extensions.vector_dims(query_vector) <> 1536
    or not (extensions.vector_norm(query_vector) > 0 and extensions.vector_norm(query_vector) < 'Infinity'::double precision)
    or space is null or space not in ('mock-token-hash-v1','openai:text-embedding-3-small:1536')
    or public_only is null or result_limit is null or result_limit not between 1 and 10
  then raise exception 'invalid search' using errcode = '22023'; end if;
  return query
    select c.id, s.id, s.logical_key, s.source_revision, s.title, c.section_title,
      case when s.audience = 'public' then s.source_url end, s.publisher, s.retrieved_at, s.audience, c.content,
      1 - (c.embedding operator(extensions.<=>) query_vector)
    from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id
    where s.is_active and s.logical_key is not null and s.embedding_space = space and c.embedding_model = space
      and c.embedding is not null and (not public_only or s.audience = 'public')
    order by c.embedding operator(extensions.<=>) query_vector, s.logical_key, c.chunk_index
    limit result_limit;
end;
$$;
create function public.match_knowledge(query_vector extensions.vector, space text, public_only boolean, result_limit integer)
returns table (chunk_id uuid, source_id uuid, source_key text, source_revision integer, title text, section text,
  source_url text, publisher text, retrieved_at timestamptz, audience text, content text, similarity double precision)
language sql stable security invoker set search_path = '' as $$
  select * from private.match_knowledge(query_vector, space, public_only, result_limit);
$$;
revoke all on function private.match_knowledge(extensions.vector,text,boolean,integer),
  public.match_knowledge(extensions.vector,text,boolean,integer) from public, anon, authenticated, service_role;
grant execute on function private.match_knowledge(extensions.vector,text,boolean,integer),
  public.match_knowledge(extensions.vector,text,boolean,integer) to authenticated;

create function private.list_knowledge_sources(page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.knowledge_staff() then raise exception 'knowledge unavailable' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.source_key) from (
    select distinct on (logical_key) logical_key as source_key, title, publisher, audience,
      case when audience = 'public' then source_url end as source_url, retrieved_at, source_revision, category
    from public.knowledge_sources where is_active and logical_key is not null
    order by logical_key, source_revision desc, id
    offset greatest(0, least(coalesce(page_offset,0),500)) limit 20
  ) s), '[]'::jsonb);
end;
$$;
create function public.list_knowledge_sources(page_offset integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.list_knowledge_sources(page_offset); $$;
revoke all on function private.list_knowledge_sources(integer), public.list_knowledge_sources(integer)
  from public, anon, authenticated, service_role;
grant execute on function private.list_knowledge_sources(integer), public.list_knowledge_sources(integer) to authenticated;

alter table public.education_articles
  add column draft_key uuid,
  add column published_version integer;
create unique index education_draft_idempotency on public.education_articles (created_by,draft_key);
create table private.education_article_versions (
  article_id uuid not null references public.education_articles(id) on delete restrict,
  version integer not null,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  status text not null,
  content jsonb not null,
  reason text,
  written_at timestamptz not null default statement_timestamp(),
  primary key (article_id, version)
);
alter table private.education_article_versions enable row level security;
revoke all on private.education_article_versions from public, anon, authenticated, service_role, dentassist_clinical_writer;
create trigger immutable_education_versions before update or delete on private.education_article_versions
  for each row execute function private.reject_append_only_change();

-- Validate shape at the database boundary even for callers bypassing the UI.
create function private.assert_education_content(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  section jsonb;
  piece jsonb;
begin
  if jsonb_typeof(payload) is distinct from 'object' or pg_column_size(payload) > 40000
    or payload - array['title','summary','sections'] <> '{}'::jsonb
    or jsonb_typeof(payload->'title') is distinct from 'string' or char_length(btrim(payload->>'title')) not between 4 and 120
    or jsonb_typeof(payload->'summary') is distinct from 'string' or char_length(btrim(payload->>'summary')) not between 10 and 400
    or jsonb_typeof(payload->'sections') is distinct from 'array'
  then raise exception 'invalid article' using errcode = '22023'; end if;
  if jsonb_array_length(payload->'sections') not between 1 and 6 then
    raise exception 'invalid article sections' using errcode = '22023'; end if;
  for section in select value from jsonb_array_elements(payload->'sections') loop
    if jsonb_typeof(section) is distinct from 'object' or section - array['heading','paragraphs','citationRefs'] <> '{}'::jsonb
      or jsonb_typeof(section->'heading') is distinct from 'string' or char_length(btrim(section->>'heading')) not between 3 and 100
      or jsonb_typeof(section->'paragraphs') is distinct from 'array' or jsonb_typeof(section->'citationRefs') is distinct from 'array'
    then raise exception 'invalid section' using errcode = '22023'; end if;
    if jsonb_array_length(section->'paragraphs') not between 1 and 5 or jsonb_array_length(section->'citationRefs') not between 1 and 5
    then raise exception 'invalid references' using errcode = '22023'; end if;
    for piece in select value from jsonb_array_elements(section->'paragraphs') loop
      if jsonb_typeof(piece) is distinct from 'string' or char_length(btrim(piece #>> '{}')) not between 10 and 1000
      then raise exception 'invalid paragraph' using errcode = '22023'; end if;
    end loop;
    for piece in select value from jsonb_array_elements(section->'citationRefs') loop
      if jsonb_typeof(piece) is distinct from 'object' or piece - array['chunkId','quote'] <> '{}'::jsonb
        or jsonb_typeof(piece->'chunkId') is distinct from 'string'
        or (piece->>'chunkId') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(piece->'quote') is distinct from 'string' or char_length(btrim(piece->>'quote')) not between 12 and 600
      then raise exception 'invalid citation' using errcode = '22023'; end if;
      perform 1 from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id
      where c.id = (piece->>'chunkId')::uuid and s.audience = 'public' and s.is_active and s.logical_key is not null
        and s.source_url like 'https://www.nidcr.nih.gov/health-info/%'
        and strpos(c.content, piece->>'quote') > 0 for share of s;
      if not found then raise exception 'citation unavailable' using errcode = '22023'; end if;
    end loop;
  end loop;
end;
$$;
revoke all on function private.assert_education_content(jsonb) from public, anon, authenticated, service_role;

create function private.education_citations(payload jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('chunkId', c.id, 'sourceRevisionId',s.id,'revision',s.source_revision,
    'title',s.title,'publisher',s.publisher,'section',c.section_title,'url',s.source_url,'accessedAt',s.retrieved_at,
    'quote',refs.value->>'quote') order by refs.ordinality, sections.ordinality), '[]'::jsonb)
  from jsonb_array_elements(payload->'sections') with ordinality sections
  cross join lateral jsonb_array_elements(sections.value->'citationRefs') with ordinality refs
  join public.knowledge_chunks c on c.id = (refs.value->>'chunkId')::uuid
  join public.knowledge_sources s on s.id = c.source_id and s.audience = 'public' and s.is_active and s.logical_key is not null
    and s.source_url like 'https://www.nidcr.nih.gov/health-info/%';
$$;
revoke all on function private.education_citations(jsonb) from public, anon, authenticated, service_role;

create function private.education_visible(payload jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select payload is not null and jsonb_array_length(private.education_citations(payload)) > 0
    and jsonb_array_length(private.education_citations(payload)) = (
      select sum(jsonb_array_length(s.value->'citationRefs')) from jsonb_array_elements(payload->'sections') s
    );
$$;
revoke all on function private.education_visible(jsonb) from public, anon, authenticated, service_role;

create function private.education_public(article_slug text, search_text text, article_category text, page_offset integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when article_slug is not null then (
    select jsonb_build_object('slug', a.slug,'category',a.category,'version',v.version,'publishedAt',v.written_at,
      'reviewedAt', approval.written_at, 'content',v.content,'citations',private.education_citations(v.content))
    from public.education_articles a join private.education_article_versions v on v.article_id=a.id and v.version=a.published_version
    join private.education_article_versions approval on approval.article_id=a.id and approval.version=v.version-1
    where a.slug = article_slug and v.action='publish' and approval.action='approve' and private.education_visible(v.content)
  ) else coalesce((
    select jsonb_agg(to_jsonb(e) order by e.title,e.slug) from (
      select a.slug, a.category, v.content->>'title' as title, v.content->>'summary' as summary, v.written_at as "publishedAt"
      from public.education_articles a join private.education_article_versions v on v.article_id=a.id and v.version=a.published_version
      where v.action='publish' and private.education_visible(v.content)
        and (article_category is null or a.category = article_category)
        and (search_text is null or strpos(lower((v.content->>'title') || ' ' || (v.content->>'summary')), lower(left(search_text,100))) > 0)
      order by title,a.slug offset greatest(0, least(coalesce(page_offset,0),500)) limit 20
    ) e
  ), '[]'::jsonb) end;
$$;
create function public.education_public(article_slug text, search_text text, article_category text, page_offset integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.education_public(article_slug,search_text,article_category,page_offset);
$$;
revoke all on function private.education_public(text,text,text,integer), public.education_public(text,text,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function private.education_public(text,text,text,integer), public.education_public(text,text,text,integer)
  to anon, authenticated;

create function private.education_drafts(article_id uuid, page_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.knowledge_staff() then raise exception 'education unavailable' using errcode = '42501'; end if;
  if article_id is not null then
    return (select jsonb_build_object('id',a.id,'slug',a.slug,'category',a.category,'owner',a.created_by,
      'status',a.status,'version',a.version,'original',a.generated_content,'content',coalesce(a.reviewed_content,a.generated_content),
      'publishedVersion',a.published_version,'citations',private.education_citations(coalesce(a.reviewed_content,a.generated_content)),
      'history', (select jsonb_agg(jsonb_build_object('version',v.version,'action',v.action,'reason',v.reason,'date',v.written_at)
        order by v.version desc) from (select * from private.education_article_versions e where e.article_id=a.id
        order by e.version desc limit 30) v))
      from public.education_articles a where a.id=article_id and a.draft_key is not null);
  end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.updated_at desc,r.id) from (
    select a.id,a.slug,a.title,a.category,a.status,a.version,a.updated_at
    from public.education_articles a where a.draft_key is not null
    order by a.updated_at desc,a.id offset greatest(0,least(coalesce(page_offset,0),500)) limit 20
  ) r), '[]'::jsonb);
end;
$$;
create function public.education_drafts(article_id uuid, page_offset integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.education_drafts(article_id,page_offset); $$;
revoke all on function private.education_drafts(uuid,integer), public.education_drafts(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function private.education_drafts(uuid,integer), public.education_drafts(uuid,integer) to authenticated;

-- The restricted writer alone can persist original model output. Later changes use JWT identity.
create function private.create_education_draft(actor uuid, request_key uuid, topic text, payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform 1 from public.profiles p where p.id=actor and p.is_active and private.demo_scope_allows(actor,actor)
    and not exists (select 1 from private.demo_sessions d where d.actor_id=actor) for share;
  if not found then raise exception 'education unavailable' using errcode = '42501'; end if;
  if request_key is null or topic is null or topic not in ('oral-hygiene','dry-mouth','dental-sealants','fluoride') then
    raise exception 'invalid topic' using errcode = '22023'; end if;
  perform private.assert_education_content(payload);
  insert into public.education_articles(slug,title,category,generated_content,created_by,draft_key)
    values(topic||'-'||gen_random_uuid(),payload->>'title',topic,payload,actor,request_key)
    on conflict (created_by,draft_key) do nothing returning id into result_id;
  if not found then
    select a.id into result_id from public.education_articles a
      where a.created_by=actor and a.draft_key=request_key and a.category=topic;
    if not found then raise exception 'different draft topic' using errcode='55000'; end if;
    return result_id;
  end if;
  insert into private.education_article_versions(article_id,version,actor_id,action,status,content)
    values(result_id,1,actor,'create','draft',payload);
  insert into public.audit_logs(actor_id,action,resource_type,resource_id,new_version)
    values(actor,'education.create','education_article',result_id,1);
  return result_id;
end;
$$;
revoke all on function private.create_education_draft(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function private.create_education_draft(uuid,uuid,text,jsonb) to dentassist_clinical_writer;

create function private.mutate_education(target_id uuid, operation text, expected_version integer, payload jsonb, reason text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  a public.education_articles%rowtype;
  actor uuid := auth.uid();
  actor_role text;
  next_status text;
  next_content jsonb;
  next_version integer;
begin
  if not private.knowledge_staff() then raise exception 'education unavailable' using errcode='42501'; end if;
  select p.role into actor_role from public.profiles p where p.id=actor and p.is_active for share;
  if not found or operation is null or operation not in ('edit','submit','approve','reject','revise','publish','unpublish')
    or (operation in ('approve','reject') and actor_role <> 'dentist')
    or (operation in ('publish','unpublish') and actor_role <> 'practice_admin')
  then raise exception 'education unavailable' using errcode='42501'; end if;
  select * into a from public.education_articles e where e.id=target_id and e.draft_key is not null for update;
  if not found then raise exception 'article missing' using errcode='P0002'; end if;
  if operation in ('edit','submit','revise') and actor <> a.created_by and actor_role not in ('dentist','practice_admin')
  then raise exception 'education unavailable' using errcode='42501'; end if;
  if a.version is distinct from expected_version then raise exception 'stale article' using errcode='55000'; end if;
  if (operation='edit') <> (payload is not null) or (operation='reject') <> (reason is not null)
    or (reason is not null and char_length(btrim(reason)) not between 3 and 500)
  then raise exception 'invalid action payload' using errcode='22023'; end if;
  next_status := case
    when operation='edit' and a.status='draft' then 'draft'
    when operation='submit' and a.status='draft' then 'pending_review'
    when operation='approve' and a.status='pending_review' then 'approved'
    when operation='reject' and a.status='pending_review' then 'rejected'
    when operation='revise' and a.status in ('published','rejected','approved') then 'draft'
    when operation='publish' and a.status='approved' and a.reviewed_by is not null then 'published'
    when operation='unpublish' and a.published_version is not null then
      case when a.status='published' then 'approved' else a.status end
  end;
  if next_status is null then raise exception 'invalid transition' using errcode='55000'; end if;
  next_content := coalesce(payload,a.reviewed_content,a.generated_content);
  if operation not in ('unpublish','reject','revise') then perform private.assert_education_content(next_content); end if;
  if operation='publish' and not exists (select 1 from private.education_article_versions v
    where v.article_id=target_id and v.version=a.version and v.action='approve')
  then raise exception 'current dentist approval required' using errcode='55000'; end if;
  next_version := a.version+1;
  update public.education_articles e set
    version=next_version, status=next_status, title=next_content->>'title',
    reviewed_content=next_content,
    reviewed_by=case when operation='approve' then actor when operation in ('edit','revise') then null else a.reviewed_by end,
    published_version=case when operation='publish' then next_version when operation='unpublish' then null else a.published_version end,
    published_content=case when operation='publish' then next_content else a.published_content end,
    published_by=case when operation='publish' then actor else a.published_by end,
    published_at=case when operation='publish' then statement_timestamp() else a.published_at end
    where e.id=target_id;
  insert into private.education_article_versions(article_id,version,actor_id,action,status,content,reason)
    values(target_id,next_version,actor,operation,next_status,next_content,reason);
  insert into public.audit_logs(actor_id,action,resource_type,resource_id,previous_version,new_version)
    values(actor,'education.'||operation,'education_article',target_id,a.version,next_version);
  return next_version;
end;
$$;
create function public.mutate_education(target_id uuid, operation text, expected_version integer, payload jsonb, reason text)
returns integer language sql security invoker set search_path = '' as $$
  select private.mutate_education(target_id,operation,expected_version,payload,reason);
$$;
revoke all on function private.mutate_education(uuid,text,integer,jsonb,text), public.mutate_education(uuid,text,integer,jsonb,text)
  from public, anon, authenticated, service_role;
grant execute on function private.mutate_education(uuid,text,integer,jsonb,text), public.mutate_education(uuid,text,integer,jsonb,text)
  to authenticated;

-- Add knowledge to the existing shared atomic paid-attempt budget.
create or replace function private.consume_resource_quota(actor uuid, category text, operation text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor_role text;
  at_time timestamptz := pg_catalog.statement_timestamp();
  minute_window timestamptz := pg_catalog.date_trunc('minute', at_time, 'UTC');
  daily_window timestamptz := pg_catalog.date_trunc('day', at_time, 'UTC');
  actor_max integer;
  limit_row record;
begin
  select role into actor_role from public.profiles where id = actor and is_active for share;
  if not coalesce(
    (category = 'clinical' and actor_role in ('dentist', 'assistant', 'practice_admin'))
    or (category = 'insurance' and actor_role in ('admin_staff', 'practice_admin'))
    or (category in ('knowledge','education') and actor_role in ('dentist','assistant','admin_staff','practice_admin')
      and private.demo_scope_allows(actor, actor)
      and (operation <> 'openai_attempt' or not exists (select 1 from private.demo_sessions where actor_id=actor))), false)
  then raise exception 'resource quota forbidden' using errcode = '42501'; end if;

  if operation = 'openai_attempt' and not exists (select 1 from private.inference_control where singleton and enabled)
  then raise exception 'live inference disabled' using errcode = 'DA002'; end if;

  actor_max := case operation
    when 'ask' then case when category='knowledge' then 10 end
    when 'draft' then case when category='education' then 5 end
    when 'reserve' then 30
    when 'complete' then 40
    when 'download' then 120
    when 'parse_source' then case when category = 'insurance' then 50 end
    when 'generate' then case when category = 'insurance' then 20 else 35 end
    when 'openai_attempt' then 24
  end;
  if actor_max is null then raise exception 'unsupported resource quota' using errcode = '22023'; end if;

  -- Every request acquires the shared bucket first. A failed bucket rolls back earlier increments.
  for limit_row in
    select * from (values
      (1, case when operation = 'openai_attempt' then 'openai_minute' else category || '_' || operation end,
        'application', minute_window, case when operation = 'openai_attempt' then 12 else 240 end),
      (2, 'openai_daily', 'application', daily_window, 100),
      (3, case when operation = 'openai_attempt' then 'openai_daily' else category || '_' || operation end,
        actor::text, case when operation in ('openai_attempt','draft') then daily_window else minute_window end, actor_max)
    ) as buckets(lock_order, bucket, subject, starts, ceiling)
    where lock_order <> 2 or operation = 'openai_attempt'
    order by lock_order
  loop
    insert into private.resource_quotas as quota (bucket, subject, window_start, hits)
    values (limit_row.bucket, limit_row.subject, limit_row.starts, 1)
    on conflict (bucket, subject) do update set
      window_start = excluded.window_start,
      hits = case when quota.window_start < excluded.window_start then 1 else quota.hits + 1 end
    where quota.window_start < excluded.window_start
      or (quota.window_start = excluded.window_start and quota.hits < limit_row.ceiling);
    if not found then raise exception 'resource quota exceeded' using errcode = 'DA001'; end if;
  end loop;
end;
$$;
revoke all on function private.consume_resource_quota(uuid, text, text)
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.consume_resource_quota(uuid, text, text) to dentassist_clinical_writer;
