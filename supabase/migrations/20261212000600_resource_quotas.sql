-- Bounded rows per active staff ID and quota bucket, shared by all application instances.
create table private.resource_quotas (
  bucket text not null,
  subject text not null,
  window_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (bucket, subject)
);
alter table private.resource_quotas enable row level security;
revoke all on table private.resource_quotas from public, anon, authenticated, service_role, dentassist_clinical_writer;

-- Operators can stop all new paid attempts on warm and cold application instances.
create table private.inference_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null
);
alter table private.inference_control enable row level security;
revoke all on table private.inference_control from public, anon, authenticated, service_role, dentassist_clinical_writer;
insert into private.inference_control (enabled) values (true);

create function private.consume_resource_quota(actor uuid, category text, operation text) returns void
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
    or (category = 'insurance' and actor_role in ('admin_staff', 'practice_admin')), false)
  then raise exception 'resource quota forbidden' using errcode = '42501'; end if;

  if operation = 'openai_attempt' and not exists (select 1 from private.inference_control where singleton and enabled)
  then raise exception 'live inference disabled' using errcode = 'DA002'; end if;

  actor_max := case operation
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
        actor::text, case when operation = 'openai_attempt' then daily_window else minute_window end, actor_max)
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
