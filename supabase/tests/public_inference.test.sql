begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(22);
select ok(relrowsecurity, relname || ' uses RLS') from pg_class where oid in (
  'private.public_ai_control'::regclass, 'private.public_ai_reservations'::regclass,
  'private.public_ai_corpus_vectors'::regclass, 'private.public_ai_query_vectors'::regclass,
  'private.public_demo_library'::regclass);
select ok(not has_table_privilege('dentassist_clinical_writer','private.public_ai_reservations','select,insert,update,delete'), 'writer has no raw ledger privileges');
select ok(not has_table_privilege('dentassist_clinical_writer','private.public_demo_library','select,insert,update,delete'), 'writer has no raw library privileges');
select ok(not has_function_privilege('authenticated','private.admit_public_ai(uuid,text,uuid,text)','execute'), 'JWTs cannot reserve directly');
select ok(not has_function_privilege('anon','private.match_public_ai(uuid,text)','execute'), 'signed out clients cannot retrieve live vectors');
select ok(has_function_privilege('dentassist_clinical_writer','private.match_public_ai(uuid,text)','execute'), 'writer can retrieve approved passages');
select is(private.read_public_demo_library(null,null,null),'[]'::jsonb,'library has no published samples until operator approval');
select ok(not (select enabled from private.public_ai_control where singleton), 'public live switch starts disabled');
select throws_ok($$select private.admit_public_ai(gen_random_uuid(),'knowledge',null,'dry-mouth')$$,
  '42501', 'public inference unavailable', 'anonymous requests require a provisioned workspace');
insert into auth.users (id,is_anonymous) values ('43000000-0000-4000-8000-000000000001',true);
update private.demo_control set enabled = true;
select private.open_demo_workspace('43000000-0000-4000-8000-000000000001','dentist');
select throws_ok($$select private.admit_public_ai('43000000-0000-4000-8000-000000000001','knowledge',null,'unapproved')$$,
  '42501', 'topic inference unavailable', 'the database rejects topics outside the catalog');
select is(private.admit_public_ai('43000000-0000-4000-8000-000000000001','knowledge',null,'dry-mouth'),
  '{}'::jsonb, 'a provisioned dentist is still denied while spending is closed');
insert into private.public_ai_reservations(id, actor_id, operation, slot, admitted_at) values (
  '43000000-0000-4000-8000-000000000002','43000000-0000-4000-8000-000000000001',
  'knowledge','dry-mouth',statement_timestamp()
);
update private.public_ai_control set enabled = true;
select lives_ok($$select private.complete_public_ai(
  '43000000-0000-4000-8000-000000000001','43000000-0000-4000-8000-000000000002',18433,5000,true,null
)$$, 'excess usage can be reconciled without losing the recorded charge');
select is((select charge from private.public_ai_reservations), 4804125::bigint, 'over-bound actual usage stays fully charged');
select ok(not (select enabled from private.public_ai_control where singleton), 'excess usage closes the database switch');
insert into private.public_ai_reservations(id, actor_id, operation, slot, admitted_at) values
  ('43000000-0000-4000-8000-000000000003','43000000-0000-4000-8000-000000000001','knowledge','fluoride',statement_timestamp()),
  ('43000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','education','scrubbed',statement_timestamp());
select is(private.complete_public_ai('43000000-0000-4000-8000-000000000001',
  '43000000-0000-4000-8000-000000000003',450,null,true,'{"fixture":true}'::jsonb), false, 'partial counters cannot accept a live result');
select is((select charge from private.public_ai_reservations where slot='fluoride'),4804000::bigint,'partial counters retain the reservation');
select is(private.complete_public_ai('43000000-0000-4000-8000-000000000001',
  '43000000-0000-4000-8000-000000000004',18433,5000,true,'{"fixture":true}'::jsonb), false, 'a late response cannot attach content to a deleted workspace');
select is((select charge from private.public_ai_reservations where slot='scrubbed'),4804125::bigint,'late excess charges still reconcile upward');
select * from finish();
rollback;
