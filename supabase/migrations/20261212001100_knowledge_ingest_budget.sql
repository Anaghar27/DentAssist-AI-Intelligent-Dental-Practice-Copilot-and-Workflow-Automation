-- The owner-run ingestion process shares the paid-attempt gate with the application.
-- Admission is committed in a separate statement before sending a provider request.
create function private.admit_knowledge_ingest_batch() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  starts_at timestamptz := statement_timestamp();
  bucket_row record;
begin
  if not exists (select 1 from private.inference_control where singleton and enabled) then
    raise exception 'live inference disabled' using errcode='DA002';
  end if;
  for bucket_row in select * from (values
    (1,'openai_minute',date_trunc('minute',starts_at,'UTC'),12),
    (2,'openai_daily',date_trunc('day',starts_at,'UTC'),100)
  ) as buckets(lock_order,bucket,window_start,ceiling) order by lock_order
  loop
    insert into private.resource_quotas as quota (bucket,subject,window_start,hits)
      values(bucket_row.bucket,'application',bucket_row.window_start,1)
    on conflict (bucket,subject) do update set window_start=excluded.window_start,
      hits=case when quota.window_start < excluded.window_start then 1 else quota.hits+1 end
    where quota.window_start < excluded.window_start
      or (quota.window_start = excluded.window_start and quota.hits < bucket_row.ceiling);
    if not found then raise exception 'resource quota exceeded' using errcode='DA001'; end if;
  end loop;
end;
$$;
revoke all on function private.admit_knowledge_ingest_batch()
  from public, anon, authenticated, service_role, dentassist_clinical_writer;
