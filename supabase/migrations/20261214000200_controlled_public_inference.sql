-- Live public inference starts closed. Money is measured in billionths of USD.
create table private.public_ai_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  daily_limit bigint not null default 0 check (daily_limit between 0 and 50000000),
  daily_attempt_limit integer not null default 0 check (daily_attempt_limit between 0 and 40),
  monthly_limit bigint not null default 0 check (monthly_limit between 0 and 1000000000)
);
insert into private.public_ai_control default values;

create table private.public_ai_reservations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  actor_id uuid not null,
  operation text not null check (operation in ('clinical','insurance','knowledge','education')),
  slot text not null,
  workflow_id uuid,
  admitted_at timestamptz not null,
  charge bigint not null default 4804000 check (charge >= 0),
  completed boolean not null default false,
  accepted boolean not null default false check (not accepted or completed),
  result jsonb,
  unique (actor_id, operation, slot)
);
create index public_ai_reservations_admitted on private.public_ai_reservations(admitted_at);

-- Public live vectors are stored independently from the original mock corpus.
create table private.public_ai_corpus_vectors (
  chunk_id uuid primary key references public.knowledge_chunks(id),
  embedding extensions.vector(1536) not null,
  check (extensions.vector_norm(embedding) > 0 and extensions.vector_norm(embedding) < 'Infinity'::double precision)
);
create table private.public_ai_query_vectors (
  topic text primary key check (topic in ('oral-hygiene','dry-mouth','dental-sealants','fluoride','unsupported')),
  embedding extensions.vector(1536) not null,
  check (extensions.vector_norm(embedding) > 0 and extensions.vector_norm(embedding) < 'Infinity'::double precision)
);

alter table private.public_ai_control enable row level security;
alter table private.public_ai_reservations enable row level security;
alter table private.public_ai_corpus_vectors enable row level security;
alter table private.public_ai_query_vectors enable row level security;
revoke all on private.public_ai_control, private.public_ai_reservations, private.public_ai_corpus_vectors,
  private.public_ai_query_vectors from public, anon, authenticated, service_role, dentassist_clinical_writer;

create function private.admit_public_ai(actor uuid, kind text, workflow uuid, topic text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  budget private.public_ai_control;
  existing private.public_ai_reservations;
  admitted timestamptz;
  purchase uuid;
  day_start timestamptz;
  month_start timestamptz;
  request_slot text := coalesce(topic, 'fixture');
begin
  if not exists (select 1 from private.demo_sessions s join public.profiles p on p.id = s.actor_id
      join auth.users u on u.id = s.actor_id
      where s.actor_id = actor and s.expires_at > pg_catalog.clock_timestamp() + interval '20 seconds'
        and u.is_anonymous and p.is_active and private.demo_scope_allows(actor, actor)
        and case kind when 'clinical' then p.role in ('dentist','assistant','practice_admin')
                      when 'insurance' then p.role in ('admin_staff','practice_admin')
                      else kind in ('knowledge','education') end)
  then raise exception 'public inference unavailable' using errcode = '42501'; end if;

  if kind in ('clinical','insurance') then
    if topic is not null or not exists (
      select 1 from public.workflows w join public.documents d on d.id = w.document_id
      join public.patients p on p.id = w.patient_id
      where w.id = workflow and w.created_by = actor and w.status = 'processing' and w.workflow_type = kind
        and p.created_by = actor and d.patient_id = p.id and p.display_name = 'Maya Bennett'
        and d.uploaded_by = actor and d.upload_status = 'verified' and d.storage_mode = 'mock'
        and d.object_version = 'fixture-' || d.checksum
        and d.original_filename = case kind when 'clinical' then 'bennett-consultation.txt' else 'cedar-harbor-benefits.pdf' end
        and d.document_type::text = case kind when 'clinical' then 'clinical_transcript' else 'insurance_pdf' end
        and private.is_demo_fixture(kind, pg_catalog.jsonb_build_object(
          'filename', d.original_filename, 'sizeBytes', d.size_bytes, 'checksum', d.checksum))
    ) then raise exception 'fixture inference unavailable' using errcode = '42501'; end if;
  elsif workflow is not null or topic is null or topic not in ('oral-hygiene','dry-mouth','dental-sealants','fluoride') then
    raise exception 'topic inference unavailable' using errcode = '42501';
  end if;

  -- One locked row serializes admissions and the owner kill switch across all instances.
  select * into budget from private.public_ai_control where singleton for update;
  admitted := pg_catalog.clock_timestamp();
  select * into existing from private.public_ai_reservations r
    where r.actor_id = actor and r.operation = kind and r.slot = request_slot;
  if found then return pg_catalog.jsonb_build_object('result', existing.result); end if;
  if not budget.enabled
    or not private.demo_scope_allows(actor, actor)
    or (select count(*) from private.public_ai_reservations r where r.actor_id = actor) >= 4
    or exists (select 1 from private.public_ai_reservations r where r.actor_id = actor and not r.completed
      and r.admitted_at > admitted - interval '90 seconds')
    or (select count(*) from private.public_ai_reservations r where not r.completed
      and r.admitted_at > admitted - interval '90 seconds') >= 2
  then return '{}'::jsonb; end if;

  day_start := pg_catalog.date_trunc('day', admitted, 'UTC');
  month_start := pg_catalog.date_trunc('month', admitted, 'UTC');
  if admitted >= day_start + interval '23 hours 58 minutes 30 seconds'
    or (select count(*) from private.public_ai_reservations r where r.admitted_at >= day_start) >= budget.daily_attempt_limit
    or coalesce((select sum(r.charge) from private.public_ai_reservations r where r.admitted_at >= day_start), 0) + 4804000 > budget.daily_limit
    or coalesce((select sum(r.charge) from private.public_ai_reservations r where r.admitted_at >= month_start), 0) + 4804000 > budget.monthly_limit
  then return '{}'::jsonb; end if;

  insert into private.public_ai_reservations(actor_id, operation, slot, workflow_id, admitted_at)
    values (actor, kind, request_slot, workflow, admitted) returning id into purchase;
  return pg_catalog.jsonb_build_object('id', purchase);
end;
$$;

create function private.complete_public_ai(actor uuid, purchase uuid, inputs integer, outputs integer, validated boolean, payload jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  accepted_live boolean;
  confirmed_charge bigint := case when inputs > 0 and outputs >= 0 then inputs::bigint * 125 + outputs::bigint * 500 end;
begin
  if inputs > 18432 or outputs > 5000 then
    update private.public_ai_control set enabled = false where singleton;
  end if;
  update private.public_ai_reservations r set
    completed = true,
    accepted = coalesce(validated and inputs between 1 and 18432 and outputs between 0 and 5000
      and r.actor_id = actor and private.demo_scope_allows(actor,actor), false),
    charge = case when r.actor_id = actor then coalesce(confirmed_charge, r.charge)
      else greatest(r.charge, confirmed_charge) end,
    result = case when validated and inputs between 1 and 18432 and outputs between 0 and 5000
      and r.actor_id = actor and r.operation in ('knowledge','education') and pg_catalog.octet_length(payload::text) <= 16000
      and private.demo_scope_allows(actor,actor) then payload end
  where r.id = purchase and not r.completed
    and (r.actor_id = actor or (r.actor_id = '00000000-0000-0000-0000-000000000000'::uuid and confirmed_charge > r.charge))
  returning r.accepted into accepted_live;
  return coalesce(accepted_live, false);
end;
$$;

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
    if payload->>'provider' is distinct from 'openai' or payload->>'model' is distinct from 'gpt-6-luna'
      or not exists (select 1 from private.public_ai_reservations r where r.actor_id = actor
        and r.operation = category and r.workflow_id = (payload->>'workflowId')::uuid and r.accepted)
    then raise exception 'demo requires mock generation' using errcode = '42501'; end if;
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

create function private.match_public_ai(actor uuid, topic text)
returns table (chunk_id uuid, source_id uuid, source_key text, source_revision integer, title text, section text,
  source_url text, publisher text, retrieved_at timestamptz, audience text, content text, similarity double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.demo_scope_allows(actor, actor) or not exists (
    select 1 from private.demo_sessions s join public.profiles p on p.id = s.actor_id
    where s.actor_id = actor and p.is_active and s.expires_at > statement_timestamp())
  then raise exception 'public knowledge unavailable' using errcode = '42501'; end if;
  return query
    select c.id, s.id, s.logical_key, s.source_revision, s.title, c.section_title, s.source_url, s.publisher,
      s.retrieved_at, s.audience, c.content, 1 - (v.embedding operator(extensions.<=>) q.embedding)
    from private.public_ai_query_vectors q
    cross join private.public_ai_corpus_vectors v
    join public.knowledge_chunks c on c.id = v.chunk_id
    join public.knowledge_sources s on s.id = c.source_id
    where q.topic = match_public_ai.topic and s.is_active and s.audience = 'public' and s.source_revision = 1
      and s.embedding_space = 'mock-token-hash-v1' and c.embedding_model = s.embedding_space
      and s.logical_key in ('oral-hygiene','tooth-decay','gum-disease','dry-mouth','fluoride','dental-sealants','diabetes','oral-cancer')
    order by v.embedding operator(extensions.<=>) q.embedding, s.logical_key, c.chunk_index
    limit 5;
end;
$$;

-- Remove workspace-linked cached results on the existing workspace purge; retain
-- spending totals across visitor deletion until the billing and reconciliation window closes.
create function private.clear_public_ai_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.public_ai_reservations set result = null, workflow_id = null, accepted = false,
    actor_id = '00000000-0000-0000-0000-000000000000'::uuid, slot = id::text where actor_id = old.actor_id;
  delete from private.public_ai_reservations where admitted_at < statement_timestamp() - interval '65 days';
  return old;
end;
$$;
create trigger clear_public_ai_workspace after delete on private.demo_sessions
  for each row execute function private.clear_public_ai_workspace();

revoke all on function private.admit_public_ai(uuid,text,uuid,text), private.complete_public_ai(uuid,uuid,integer,integer,boolean,jsonb),
  private.match_public_ai(uuid,text), private.clear_public_ai_workspace()
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.admit_public_ai(uuid,text,uuid,text), private.complete_public_ai(uuid,uuid,integer,integer,boolean,jsonb),
  private.match_public_ai(uuid,text) to dentassist_clinical_writer;

-- Operator-reviewed public examples have no patient, visitor or staff account binding.
create table private.public_demo_library (
  slug text primary key check (slug in ('oral-hygiene','dry-mouth','dental-sealants','fluoride')),
  content jsonb not null,
  reviewed_at timestamptz not null default statement_timestamp()
);
alter table private.public_demo_library enable row level security;
revoke all on private.public_demo_library from public, anon, authenticated, service_role, dentassist_clinical_writer;

create function private.read_public_demo_library(article_slug text, search_text text, category text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when article_slug is not null then (
    select pg_catalog.jsonb_build_object('slug', l.slug, 'category', l.slug, 'version', 1,
      'publishedAt', l.reviewed_at, 'reviewedAt', l.reviewed_at, 'content', l.content,
      'citations', private.education_citations(l.content))
    from private.public_demo_library l where l.slug = article_slug and private.education_visible(l.content)
  ) else coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', l.slug, 'category', l.slug,
      'title', l.content->>'title', 'summary', l.content->>'summary', 'publishedAt', l.reviewed_at)
      order by l.content->>'title')
    from private.public_demo_library l where private.education_visible(l.content)
      and (category is null or l.slug = category)
      and (search_text is null or pg_catalog.strpos(pg_catalog.lower((l.content->>'title') || ' ' || (l.content->>'summary')),
        pg_catalog.lower(pg_catalog.left(search_text, 100))) > 0)
  ), '[]'::jsonb) end;
$$;
revoke all on function private.read_public_demo_library(text,text,text) from public, anon, authenticated, service_role, dentassist_clinical_writer;
grant execute on function private.read_public_demo_library(text,text,text) to dentassist_clinical_writer;
