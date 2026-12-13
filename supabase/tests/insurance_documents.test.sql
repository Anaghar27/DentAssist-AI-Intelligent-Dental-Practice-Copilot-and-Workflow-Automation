begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);
select has_column('public', 'ai_runs', 'schema_version', 'run records schema version');
select has_trigger('public', 'insurance_records', 'insurance_records_guard_draft', 'insurance draft has an immutable update guard');
select ok(not has_function_privilege('anon', 'private.insurance_write(uuid,text,jsonb)', 'execute'), 'anon cannot execute insurance writer');
select ok(not has_function_privilege('authenticated', 'private.insurance_write(uuid,text,jsonb)', 'execute'), 'authenticated cannot execute insurance writer');
select ok(not has_function_privilege('service_role', 'private.insurance_write(uuid,text,jsonb)', 'execute'), 'service role cannot execute insurance writer');
select ok(has_function_privilege('dentassist_clinical_writer', 'private.insurance_write(uuid,text,jsonb)', 'execute'), 'restricted writer can use insurance operations');
select ok(not has_table_privilege('dentassist_clinical_writer', 'public.insurance_records', 'insert'), 'restricted writer cannot insert insurance records directly');

insert into auth.users (id, email) values
  ('40000000-0000-4000-8000-000000000001', 'admin.insurance-fixture@dentassist.test'),
  ('40000000-0000-4000-8000-000000000002', 'assistant.insurance-fixture@dentassist.test');
insert into public.profiles (id, full_name, role) values
  ('40000000-0000-4000-8000-000000000001', 'Insurance admin fixture', 'admin_staff'),
  ('40000000-0000-4000-8000-000000000002', 'Insurance assistant fixture', 'assistant');
insert into public.patients (id, patient_code, display_name, created_by)
values ('40000000-0000-4000-8000-000000000003', 'DEMO-P981', 'Insurance fixture', '40000000-0000-4000-8000-000000000001');

create temporary table insurance_fixture (doc_id uuid, flow_id uuid);
insert into insurance_fixture (doc_id)
select (private.insurance_write('40000000-0000-4000-8000-000000000001', 'reserve',
  jsonb_build_object('patientId', '40000000-0000-4000-8000-000000000003', 'storageMode', 'mock',
    'filename', 'fixture.pdf', 'sizeBytes', 42, 'checksum', repeat('a', 64)))->>'id')::uuid;

select is((select mime_type from public.documents where id = (select doc_id from insurance_fixture)),
  'application/pdf', 'active admin reserves a managed PDF');
select throws_ok($$ select private.insurance_write('40000000-0000-4000-8000-000000000002', 'storage',
  jsonb_build_object('documentId', (select doc_id from insurance_fixture), 'storageMode', 'mock')) $$,
  '42501', 'insurance role required', 'restricted writer checks the actor role');
select is(private.insurance_write('40000000-0000-4000-8000-000000000001', 'verify',
  jsonb_build_object('documentId', (select doc_id from insurance_fixture), 'storageMode', 'mock', 'version', 'fixture-v1'))->>'version',
  'fixture-v1', 'a managed PDF binds an immutable version');
select throws_ok($$ update public.documents set object_version = 'different' where id = (select doc_id from insurance_fixture) $$,
  '42501', 'managed source metadata is immutable', 'version cannot be changed even by table owner');

update insurance_fixture set flow_id = (private.insurance_write('40000000-0000-4000-8000-000000000001', 'claim',
  jsonb_build_object('patientId', '40000000-0000-4000-8000-000000000003', 'documentId', doc_id,
    'storageMode', 'mock', 'version', 'fixture-v1', 'checksum', repeat('a', 64),
    'idempotencyKey', 'insurance-pgtap-claim', 'requestHash', repeat('b', 64)))->>'workflowId')::uuid;
select is((select status from public.workflows where id = (select flow_id from insurance_fixture)), 'processing', 'verified PDF can enter processing');
select lives_ok($$ select private.insurance_write('40000000-0000-4000-8000-000000000001', 'start_run',
  jsonb_build_object('workflowId', (select flow_id from insurance_fixture), 'provider', 'mock',
    'model', 'test', 'promptVersion', 'test', 'schemaVersion', 'insurance-v1')) $$, 'verified PDF supports a processing run');
select throws_ok($$ select private.insurance_write('40000000-0000-4000-8000-000000000001', 'succeed',
  jsonb_build_object('workflowId', (select flow_id from insurance_fixture), 'draft', '[]'::jsonb,
    'evidence', '{}'::jsonb, 'warnings', '[]'::jsonb, 'attempts', 1)) $$,
  '23514', null, 'invalid data rolls back success atomically');
select is((select status from public.ai_runs where workflow_id = (select flow_id from insurance_fixture)), 'running', 'run remains running after rollback');

select private.insurance_write('40000000-0000-4000-8000-000000000001', 'succeed',
  jsonb_build_object('workflowId', (select flow_id from insurance_fixture), 'draft', '{"schemaVersion":"insurance-v1"}'::jsonb,
    'evidence', '{}'::jsonb, 'warnings', '[]'::jsonb, 'attempts', 1));
select throws_ok($$ update public.insurance_records set reviewed_data = '{}' where workflow_id = (select flow_id from insurance_fixture) $$,
  '42501', null, 'M3 draft cannot be changed into reviewed data');

select * from finish();
rollback;
