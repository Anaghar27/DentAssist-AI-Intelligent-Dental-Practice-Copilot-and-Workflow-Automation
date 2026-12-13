begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select no_plan();

select ok(has_function_privilege('authenticated', 'public.mutate_review(text,uuid,jsonb)', 'execute'), 'staff use the scoped facade');
select ok(not has_function_privilege('anon', 'public.mutate_review(text,uuid,jsonb)', 'execute'), 'anon cannot use the facade');
select ok(not has_function_privilege('dentassist_clinical_writer', 'private.mutate_review(text,uuid,jsonb)', 'execute'), 'generation writer cannot invoke review');
select ok(not has_function_privilege('service_role', 'public.mutate_review(text,uuid,jsonb)', 'execute'), 'service key does not stand in for a reviewer');
select ok(not has_table_privilege('authenticated', 'public.reviews', 'insert'), 'staff cannot insert history');
select ok(not has_table_privilege('authenticated', 'public.audit_logs', 'insert'), 'staff cannot insert audit events');

select ok(not private.review_text(to_jsonb(repeat('😀', 301)), 600, false),
  'SQL matches the shared UTF-16 string length limit');
select ok(not private.review_text(to_jsonb(chr(160) || 'leading space'), 600, false),
  'SQL matches shared trimming for nonbreaking spaces');

insert into auth.users (id, email) values
  ('40000000-0000-4000-8000-000000000001', 'dentist.review-fixture@dentassist.test'),
  ('40000000-0000-4000-8000-000000000002', 'assistant.review-fixture@dentassist.test'),
  ('40000000-0000-4000-8000-000000000003', 'inactive.review-fixture@dentassist.test');
insert into public.profiles (id, full_name, role, is_active) values
  ('40000000-0000-4000-8000-000000000001', 'Dentist fixture', 'dentist', true),
  ('40000000-0000-4000-8000-000000000002', 'Assistant fixture', 'assistant', true),
  ('40000000-0000-4000-8000-000000000003', 'Inactive fixture', 'dentist', false);
insert into public.patients (id, patient_code, display_name, created_by)
values ('40000000-0000-4000-8000-000000000004', 'DEMO-P979', 'Review fixture', '40000000-0000-4000-8000-000000000001');
insert into public.documents (id, patient_id, uploaded_by, document_type, original_filename, mime_type,
  size_bytes, checksum, storage_mode, object_key, object_version, upload_status, verified_at)
values ('40000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000004',
  '40000000-0000-4000-8000-000000000002', 'clinical_transcript', 'fixture.txt', 'text/plain',
  14, repeat('a', 64), 'mock',
  'clinical/40000000-0000-4000-8000-000000000005.txt',
  'fixture-bound-version', 'verified', now());
insert into public.workflows (id, patient_id, document_id, workflow_type, status, created_by, idempotency_key, request_hash)
values ('40000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000005',
  'clinical', 'pending_review', '40000000-0000-4000-8000-000000000002', 'review-rollback-fixture', repeat('b', 64));
insert into public.clinical_notes (id, workflow_id, generated_note, validation_warnings)
values ('40000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000006',
  '{"subjective":{"chiefComplaint":null,"duration":null},"objective":[],"assessment":null,"plan":[],"missingInformation":["Assessment"],"requiresReview":true}',
  '[{"code":"MISSING_FACT","message":"Assessment absent in synthetic fixture."}]');

create function pg_temp.force_review_audit_failure() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'injected audit failure' using errcode = '23514';
end;
$$;
create trigger m4_test_audit_failure before insert on public.audit_logs for each row
when (new.resource_id = '40000000-0000-4000-8000-000000000006')
execute function pg_temp.force_review_audit_failure();

set local role authenticated;
set local request.jwt.claim.sub = '40000000-0000-4000-8000-000000000003';
select is(public.review_dashboard_stats(), '{"activity":[],"documentsProcessed":0,"pendingReviews":0,"needsRevision":0,"approvedOutputs":0,"failures":0}'::jsonb,
  'direct stats for an inactive identity contain zero visible records or activity');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"approve"}')$$, '42501', 'review forbidden', 'inactive dentist cannot decide');
set local request.jwt.claim.sub = '40000000-0000-4000-8000-000000000002';
select is((select status from public.workflows where id = '40000000-0000-4000-8000-000000000006'),
  'pending_review', 'assistant has a readable positive control');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"approve"}')$$, '42501', 'review forbidden', 'assistant cannot approve a visible note');
set local request.jwt.claim.sub = '40000000-0000-4000-8000-000000000001';
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"approve"}')$$, '22023', 'review warnings unresolved or unacknowledged', 'direct approval requires the warning acknowledgment');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"intent":"save","correctionReason":"Fixture","payload":{"subjective":{"chiefComplaint":null,"duration":null},"objective":[],"assessment":false,"plan":[],"missingInformation":[]}}')$$,
  '22023', 'invalid correction', 'direct RPC rejects the wrong nested field type');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"intent":"save","correctionReason":"Fixture","payload":{"subjective":{"chiefComplaint":null,"duration":null},"objective":[],"assessment":null,"plan":["Synthetic plan"],"missingInformation":["Assessment"]}}')$$,
  '23514', 'injected audit failure', 'audit insertion failure aborts a valid draft mutation');

select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"request_revision","comment":"Synthetic rollback check."}')$$,
  '23514', 'injected audit failure', 'audit failure also aborts the workflow status transition');

reset role;
select is((select version from public.workflows where id = '40000000-0000-4000-8000-000000000006'), 1,
  'version rolled back');
select is((select status from public.workflows where id = '40000000-0000-4000-8000-000000000006'), 'pending_review',
  'workflow state remains pending');
select is((select reviewed_note from public.clinical_notes where id = '40000000-0000-4000-8000-000000000007'), null::jsonb,
  'corrected payload rolled back');
select is((select count(*) from public.reviews where workflow_id = '40000000-0000-4000-8000-000000000006'), 0::bigint,
  'protected history rolled back');
select is((select count(*) from public.audit_logs where resource_id = '40000000-0000-4000-8000-000000000006'), 0::bigint,
  'no audit row escaped rollback');
drop trigger m4_test_audit_failure on public.audit_logs;

set local role authenticated;
select is(public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"approve","comment":"Protected decision comment.","acknowledgedWarnings":["MISSING_FACT"]}')->>'status',
  'approved', 'the same authorized caller can approve after removal of injected failure');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":1,"decision":"approve","acknowledgedWarnings":["MISSING_FACT"]}')$$, '55000', 'stale review version', 'same version cannot approve twice');
select throws_ok($$select public.mutate_review('clinical', '40000000-0000-4000-8000-000000000007',
  '{"expectedVersion":2,"decision":"reject","comment":"Terminal fixture"}')$$, '55000', 'invalid review transition', 'terminal state cannot transition');

reset role;
select is((select metadata from public.audit_logs where resource_id = '40000000-0000-4000-8000-000000000006'),
  '{"workflow_type":"clinical","status":"approved","changed_fields_count":0}'::jsonb, 'audit contains only allowlisted metadata');
select is((select comment from public.reviews where workflow_id = '40000000-0000-4000-8000-000000000006'),
  'Protected decision comment.', 'decision comment resides in protected history');
select throws_ok($$update public.reviews set comment = null where workflow_id = '40000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'decision history is append-only even for privileged updates');
select throws_ok($$update public.clinical_notes set validation_warnings = '[]' where id = '40000000-0000-4000-8000-000000000007'$$,
  '42501', 'original warnings are immutable', 'clinical warnings are protected');
select throws_ok($$update public.documents set object_version = 'different' where id = '40000000-0000-4000-8000-000000000005'$$,
  '42501', 'managed source metadata is immutable', 'version-specific source remains immutable');

select * from finish();
rollback;
