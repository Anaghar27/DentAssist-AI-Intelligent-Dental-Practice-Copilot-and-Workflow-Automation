begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(26);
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

select is((select display_name || ':' || age_group from public.patients where created_by = '42000000-0000-4000-8000-000000000001'),
  'Maya Bennett:adult', 'new workspaces have the realistic fictional identity');
select is((select count(*)::integer from public.patients where created_by = '42000000-0000-4000-8000-000000000001'),
  1, 'one visitor owns one patient');
select ok(not has_function_privilege('dentassist_clinical_writer','private.is_demo_fixture(text,jsonb)','execute'),
  'writer cannot execute the internal allowlist helper directly');

create temporary table demo_fixture_test as
select id patient, created_by actor,
  '{"filename":"bennett-consultation.txt","sizeBytes":1343,"checksum":"aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d"}'::jsonb fixture
from public.patients where created_by = '42000000-0000-4000-8000-000000000001';
select lives_ok($$select private.demo_fixture_source(actor,'clinical',patient,fixture) from demo_fixture_test$$,
  'the new exact tuple can be bound');
select is((select private.demo_fixture_source(actor,'clinical',patient,fixture) from demo_fixture_test),
  (select id from public.documents where patient_id = (select patient from demo_fixture_test)),
  'duplicate exact initialization returns the original source');
select throws_ok($$select private.demo_fixture_source(actor,'clinical',patient,fixture || '{"filename":"other.txt"}') from demo_fixture_test$$,
  '42501', 'fixture unavailable', 'incorrect filename is denied even after a correct source exists');
select throws_ok($$select private.demo_fixture_source(actor,'clinical',patient,fixture || '{"sizeBytes":1342}') from demo_fixture_test$$,
  '42501', 'fixture unavailable', 'incorrect size is denied even after a correct source exists');
select throws_ok($$select private.demo_fixture_source(actor,'clinical',patient,fixture || '{"checksum":"wrong"}') from demo_fixture_test$$,
  '42501', 'fixture unavailable', 'incorrect checksum is denied');
select throws_ok($$select private.clinical_write(actor,'reserve',fixture || jsonb_build_object('patientId',patient,'storageMode','s3')) from demo_fixture_test$$,
  '42501', 'demo requires mock storage', 'direct writer cannot select S3 for a demo fixture');
select throws_ok($$select private.clinical_write(actor,'start_run','{"provider":"openai"}') from demo_fixture_test$$,
  '42501', 'demo requires mock generation', 'direct writer cannot start OpenAI');
select throws_ok($$select private.clinical_write(actor,'verify',jsonb_build_object('documentId',
  (select id from public.documents where patient_id = patient),'storageMode','mock','version','fixture-wrong')) from demo_fixture_test$$,
  '42501', 'demo requires the pinned fixture version', 'writer cannot substitute a different storage version');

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
