begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(18);
select ok((select relrowsecurity from pg_class where oid = 'private.resource_quotas'::regclass), 'quota table has RLS');
select ok((select relrowsecurity from pg_class where oid = 'private.inference_control'::regclass), 'kill switch has RLS');
select ok(not has_table_privilege('dentassist_clinical_writer', 'private.resource_quotas', 'update'), 'writer cannot reset counters');
select ok(not has_table_privilege('dentassist_clinical_writer', 'private.inference_control', 'update'), 'writer cannot reenable paid calls');
select ok(not has_function_privilege('authenticated', 'private.consume_resource_quota(uuid,text,text)', 'execute'), 'authenticated Data API cannot drain the budgets');
select ok(not has_function_privilege('anon', 'private.consume_resource_quota(uuid,text,text)', 'execute'), 'anonymous cannot call quota function');
select ok(has_function_privilege('dentassist_clinical_writer', 'private.consume_resource_quota(uuid,text,text)', 'execute'), 'restricted writer has function execution');

insert into auth.users (id, email) values
  ('41000000-0000-4000-8000-000000000001', 'quota.dentist@dentassist.test'),
  ('41000000-0000-4000-8000-000000000002', 'quota.admin@dentassist.test');
insert into public.profiles (id, full_name, role) values
  ('41000000-0000-4000-8000-000000000001', 'Quota fixture dentist', 'dentist'),
  ('41000000-0000-4000-8000-000000000002', 'Quota fixture administrator', 'admin_staff');

select throws_ok($$select private.consume_resource_quota('41000000-0000-4000-8000-000000000001','insurance','generate')$$,
  '42501', 'resource quota forbidden', 'role must authorize the requested category');
select lives_ok($$do $block$
begin
  for n in 1..30 loop
    perform private.consume_resource_quota('41000000-0000-4000-8000-000000000001', 'clinical', 'reserve');
  end loop;
  begin
    perform private.consume_resource_quota('41000000-0000-4000-8000-000000000001', 'clinical', 'reserve');
    raise exception 'accepted over limit';
  exception when sqlstate 'DA001' then
    null;
  end;
end;
$block$;
$$, 'actor exhausts a fixed reservation window');
select lives_ok($$do $block$
begin
  for n in 1..12 loop
    perform private.consume_resource_quota('41000000-0000-4000-8000-000000000001', 'clinical', 'openai_attempt');
  end loop;
  begin
    perform private.consume_resource_quota('41000000-0000-4000-8000-000000000002', 'insurance', 'openai_attempt');
    raise exception 'accepted over global limit';
  exception when sqlstate 'DA001' then
    null;
  end;
end;
$block$;
$$, 'insurance and clinical calls share the paid-minute application budget');

select is((select hits from private.resource_quotas where bucket = 'clinical_reserve' and subject = 'application'),
  30, 'actor rejection rolls back the shared counter increment');
select is((select hits from private.resource_quotas where bucket = 'openai_daily' and subject = 'application'),
  12, 'only admitted paid attempts increment the shared daily counter');
update private.inference_control set enabled = false where singleton;
select throws_ok($$select private.consume_resource_quota('41000000-0000-4000-8000-000000000002','insurance','openai_attempt')$$,
  'DA002', 'live inference disabled', 'owner switch stops both categories before the provider can be invoked');
select throws_ok($$select private.consume_resource_quota('41000000-0000-4000-8000-000000000001','knowledge','openai_attempt')$$,
  'DA002', 'live inference disabled', 'knowledge uses the same database kill switch');
select throws_ok($$select private.admit_knowledge_ingest_batch()$$,
  'DA002', 'live inference disabled', 'owner ingestion also respects the switch');
update private.inference_control set enabled = true where singleton;
update private.resource_quotas set window_start = window_start - interval '1 minute'
where bucket = 'openai_minute' and subject = 'application';
select lives_ok($$select private.consume_resource_quota('41000000-0000-4000-8000-000000000001','knowledge','openai_attempt')$$,
  'owner restoration and minute rollover admit the next knowledge attempt');
select is((select hits from private.resource_quotas where bucket = 'openai_minute' and subject = 'application'),
  1, 'minute rollover resets only the minute counter');
select is((select hits from private.resource_quotas where bucket = 'openai_daily' and subject = 'application'),
  13, 'daily budget still includes earlier admissions after minute rollover');

select * from finish();
rollback;
