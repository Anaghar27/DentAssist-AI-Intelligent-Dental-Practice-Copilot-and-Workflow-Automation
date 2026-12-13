begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);
select ok((select relrowsecurity from pg_class where oid = 'private.demo_sessions'::regclass), 'demo sessions require RLS');
select ok((select relrowsecurity from pg_class where oid = 'private.demo_control'::regclass), 'demo control requires RLS');
select ok(not has_function_privilege('authenticated','private.open_demo_workspace(uuid,text)','execute'), 'ordinary Auth identities cannot provision directly');
select ok(not has_function_privilege('dentassist_clinical_writer','private.purge_expired_demos(uuid)','execute'), 'the app writer cannot purge history');
select ok(not has_function_privilege('dentassist_clinical_writer','private.clinical_write_unscoped(uuid,text,jsonb)','execute'), 'the writer cannot bypass clinical isolation');
select ok(not has_function_privilege('authenticated','private.mutate_review_unscoped(text,uuid,jsonb)','execute'), 'ordinary Auth identities cannot bypass review isolation');
select ok(has_function_privilege('dentassist_clinical_writer','private.demo_fixture_source(uuid,text,uuid,jsonb)','execute'), 'the restricted writer can manage virtual fixture bindings');

insert into auth.users (id, is_anonymous) values
  ('42000000-0000-4000-8000-000000000001', true), ('42000000-0000-4000-8000-000000000002', false);
select throws_ok($$select private.open_demo_workspace('42000000-0000-4000-8000-000000000001', 'dentist')$$,
  '42501', 'demo is unavailable', 'demo enrollment starts disabled');
update private.demo_control set enabled = true where singleton;
select throws_ok($$select private.open_demo_workspace('42000000-0000-4000-8000-000000000002', 'dentist')$$,
  '42501', 'demo is unavailable', 'permanent Auth identities cannot become demo visitors');
select lives_ok($$select private.open_demo_workspace('42000000-0000-4000-8000-000000000001', 'dentist')$$,
  'an anonymous Auth identity can receive an explicitly enabled demo workspace');

insert into auth.users (id, is_anonymous)
select ('42000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, true
from generate_series(3, 32) as n;
select lives_ok($$do $test$
begin
  perform private.open_demo_workspace(('42000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'assistant')
  from generate_series(3, 31) as n;
end;
$test$;
$$, 'thirty synthetic workspaces can be active');
select throws_ok($$select private.open_demo_workspace('42000000-0000-4000-8000-000000000032', 'assistant')$$,
  'DA001', 'demo capacity reached', 'the next enrollment is denied at the database cap');
select is((select count(*)::integer from public.profiles where id = '42000000-0000-4000-8000-000000000032'),
  0, 'rejected enrollment leaves no profile');
update private.demo_sessions set expires_at = statement_timestamp() - interval '2 hours'
where actor_id = '42000000-0000-4000-8000-000000000001';
select is(private.purge_expired_demos('42000000-0000-4000-8000-000000000001'), 1, 'operator purge reclaims an expired workspace');
select lives_ok($$select private.open_demo_workspace('42000000-0000-4000-8000-000000000032', 'assistant')$$,
  'new enrollment can use reclaimed capacity');

select * from finish();
rollback;
