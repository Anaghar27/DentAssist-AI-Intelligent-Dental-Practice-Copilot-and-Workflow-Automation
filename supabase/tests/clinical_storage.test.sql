begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);
select has_column('public', 'documents', 'storage_mode', 'managed source mode is stored');
select has_trigger('public', 'documents', 'documents_guard_managed', 'verified version binding has an update guard');
select ok(has_column_privilege('authenticated', 'public.documents', 'id', 'select'), 'staff retain safe metadata access');
select ok(not has_column_privilege('authenticated', 'public.documents', 'object_key', 'select'), 'staff cannot read storage keys');
select ok(not has_column_privilege('authenticated', 'public.documents', 'object_version', 'select'), 'staff cannot read version coordinates directly');
select ok(not has_any_column_privilege('authenticated', 'public.documents', 'update'), 'staff cannot change document metadata');
select ok(not has_table_privilege('authenticated', 'public.workflows', 'update'), 'staff cannot transition workflows');
select ok(not has_table_privilege('authenticated', 'public.clinical_notes', 'insert'), 'staff cannot forge drafts');
select ok(not has_function_privilege('anon', 'private.clinical_write(uuid,text,jsonb)', 'execute'), 'anonymous sessions cannot execute the writer');
select ok(not has_function_privilege('authenticated', 'private.clinical_write(uuid,text,jsonb)', 'execute'), 'staff sessions cannot execute the writer');
select ok(has_function_privilege('dentassist_clinical_writer', 'private.clinical_write(uuid,text,jsonb)', 'execute'), 'dedicated writer can execute the protected operation');
select ok(not has_table_privilege('dentassist_clinical_writer', 'public.documents', 'insert'), 'dedicated writer cannot bypass controlled operations');

-- Exercise database transaction boundaries without network providers.
insert into auth.users (id, email) values
  ('30000000-0000-4000-8000-000000000001', 'assistant.clinical-fixture@dentassist.test'),
  ('30000000-0000-4000-8000-000000000002', 'admin.clinical-fixture@dentassist.test');
insert into public.profiles (id, full_name, role) values
  ('30000000-0000-4000-8000-000000000001', 'Assistant fixture', 'assistant'),
  ('30000000-0000-4000-8000-000000000002', 'Admin fixture', 'admin_staff');
insert into public.patients (id, patient_code, display_name, created_by)
values ('30000000-0000-4000-8000-000000000003', 'DEMO-P980', 'Clinical fixture',
  '30000000-0000-4000-8000-000000000001');
create temporary table clinical_claim as
select private.clinical_write('30000000-0000-4000-8000-000000000001', 'claim',
  jsonb_build_object('patientId', '30000000-0000-4000-8000-000000000003', 'storageMode', 'mock',
    'filename', 'fixture.txt', 'sizeBytes', 42, 'checksum', repeat('a', 64),
    'idempotencyKey', 'pg-tap-fixture-key', 'requestHash', repeat('b', 64))) as result;
select is((select result->>'outcome' from clinical_claim), 'claimed', 'clinical actor can claim processing');
select is((select status from public.workflows where id = (select (result->>'workflowId')::uuid from clinical_claim)),
  'processing', 'a newly claimed workflow is processing');
select throws_ok($$select private.clinical_write('30000000-0000-4000-8000-000000000002', 'storage',
  jsonb_build_object('documentId', (select result->>'documentId' from clinical_claim), 'storageMode', 'mock'))$$,
  '42501', 'clinical role required', 'controlled operations reject an active non-clinical role');
select is(private.clinical_write('30000000-0000-4000-8000-000000000001', 'verify',
  jsonb_build_object('documentId', (select result->>'documentId' from clinical_claim), 'storageMode', 'mock', 'version', 'fixture-v1'))->>'version',
  'fixture-v1', 'verified source records the supplied version');
select is(private.clinical_write('30000000-0000-4000-8000-000000000001', 'verify',
  jsonb_build_object('documentId', (select result->>'documentId' from clinical_claim), 'storageMode', 'mock', 'version', 'fixture-v2'))->>'version',
  'fixture-v1', 'repeat verification retains the original version');
select lives_ok($$select private.clinical_write('30000000-0000-4000-8000-000000000001', 'start_run',
  jsonb_build_object('workflowId', (select result->>'workflowId' from clinical_claim),
    'provider', 'mock', 'model', 'fixture', 'promptVersion', 'test'))$$, 'a verified source permits run creation');
select throws_ok($$select private.clinical_write('30000000-0000-4000-8000-000000000001', 'succeed',
  jsonb_build_object('workflowId', (select result->>'workflowId' from clinical_claim),
    'note', '[]'::jsonb, 'evidence', '[]'::jsonb, 'warnings', '[]'::jsonb, 'attempts', 1))$$,
    '23514', null, 'invalid note persistence rolls back the entire success transition');
select is((select status from public.ai_runs where workflow_id = (select (result->>'workflowId')::uuid from clinical_claim)),
  'running', 'run success is rolled back when inserting the note fails');
select lives_ok($$select private.clinical_write('30000000-0000-4000-8000-000000000001', 'fail',
  jsonb_build_object('workflowId', (select result->>'workflowId' from clinical_claim),
    'errorCode', 'PROVIDER_FAILURE', 'attempts', 1))$$, 'failed claim can transition safely');
select is((select count(*)::integer from public.clinical_notes where workflow_id = (select (result->>'workflowId')::uuid from clinical_claim)),
  0, 'failed transaction left no finalized clinical note');

select * from finish();
rollback;
