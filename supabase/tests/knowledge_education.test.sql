begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(31);

select ok(not has_table_privilege('anon','public.knowledge_chunks','select'), 'anonymous has no raw chunk access');
select ok(not has_table_privilege('authenticated','public.knowledge_chunks','insert'), 'authenticated cannot write vectors');
select ok(not has_table_privilege('authenticated','private.education_article_versions','update'), 'versions require transactional operations');
select ok(not has_function_privilege('authenticated','private.create_education_draft(uuid,uuid,text,jsonb)','execute'),'ordinary clients cannot insert generated content');
select ok(has_function_privilege('dentassist_clinical_writer','private.create_education_draft(uuid,uuid,text,jsonb)','execute'),'restricted writer can persist draft');
select ok(not has_function_privilege('anon','public.match_knowledge(vector,text,boolean,integer)','execute'),'anonymous cannot run retrieval');
select ok(has_function_privilege('anon','public.education_public(text,text,text,integer)','execute'),'anonymous can use published projection');
select ok(not has_table_privilege('service_role','public.education_articles','update'), 'service role cannot edit raw education articles');
select ok(not has_function_privilege('dentassist_clinical_writer','private.admit_knowledge_ingest_batch()','execute'), 'ingest admission is operator only');
select lives_ok($$select private.admit_knowledge_ingest_batch()$$, 'operator can reserve a batch without calling any provider');
select is((select hits from private.resource_quotas where bucket='openai_daily' and subject='application'), 1,
  'operator admission uses the same daily budget as application inference');
update private.inference_control set enabled=false where singleton;
select throws_ok($$select private.admit_knowledge_ingest_batch()$$, 'DA002', 'live inference disabled', 'operator batch shares the kill switch');

insert into auth.users(id,email,is_anonymous) values
 ('51000000-0000-4000-8000-000000000001','knowledge.dentist@dentassist.test',false),
 ('51000000-0000-4000-8000-000000000002','knowledge.admin@dentassist.test',false),
 ('51000000-0000-4000-8000-000000000003','knowledge.demo@dentassist.test',true);
insert into public.profiles(id,full_name,role) values
 ('51000000-0000-4000-8000-000000000001','Knowledge Dentist','dentist'),
 ('51000000-0000-4000-8000-000000000002','Knowledge Admin','practice_admin'),
 ('51000000-0000-4000-8000-000000000003','Knowledge Demo','practice_admin');
insert into private.demo_sessions(actor_id,expires_at) values
 ('51000000-0000-4000-8000-000000000003',now() - interval '1 minute');
update private.demo_control set enabled=true where singleton;

insert into public.knowledge_sources (id,source_key,logical_key,revision_digest,source_revision,embedding_space,
 title,source_url,publisher,audience,license_notes,retrieved_at,content_hash,is_active)
values ('51100000-0000-4000-8000-000000000001','tap-public.r1','tap-public','tap',1,'mock-token-hash-v1',
 'SQL public fixture','https://www.nidcr.nih.gov/health-info/dry-mouth','Synthetic SQL test','public','synthetic test',now(),repeat('a',64),false);
select throws_ok($$insert into public.knowledge_chunks (source_id,chunk_index,content,embedding,embedding_model,checksum)
 values ('51100000-0000-4000-8000-000000000001',1,'Wrong embedding space.',('[1'||repeat(',0',1535)||']')::vector,
 'openai:text-embedding-3-small:1536',repeat('c',64))$$,
 '22023','invalid managed chunk embedding','staging checks the embedding space');
insert into public.knowledge_chunks (id,source_id,chunk_index,content,embedding,embedding_model,checksum)
values ('51200000-0000-4000-8000-000000000001','51100000-0000-4000-8000-000000000001',0,
 'Synthetic education fixture evidence sentence.',
 ('[1'||repeat(',0',1535)||']')::vector,'mock-token-hash-v1',repeat('b',64));
update public.knowledge_sources set is_active=true where id='51100000-0000-4000-8000-000000000001';
-- A controlled synthetic vector labeled with the OpenAI space tests the filter without a provider call.
insert into public.knowledge_sources (id,source_key,logical_key,revision_digest,source_revision,embedding_space,
 title,source_url,publisher,audience,license_notes,retrieved_at,content_hash,is_active)
values ('51100000-0000-4000-8000-000000000002','tap-public.live','tap-public','tap',1,'openai:text-embedding-3-small:1536',
 'SQL public fixture','https://www.nidcr.nih.gov/health-info/dry-mouth','Synthetic SQL test','public','synthetic test',now(),repeat('a',64),false);
insert into public.knowledge_chunks (id,source_id,chunk_index,content,embedding,embedding_model,checksum)
values ('51200000-0000-4000-8000-000000000002','51100000-0000-4000-8000-000000000002',0,
 'Synthetic education fixture evidence sentence.',
 ('[1'||repeat(',0',1535)||']')::vector,'openai:text-embedding-3-small:1536',repeat('b',64));
update public.knowledge_sources set is_active=true where id='51100000-0000-4000-8000-000000000002';
select throws_ok($$insert into public.knowledge_chunks (source_id,chunk_index,content,embedding,embedding_model,checksum)
 values ('51100000-0000-4000-8000-000000000001',1,'Added to an active revision.',('[1'||repeat(',0',1535)||']')::vector,
 'mock-token-hash-v1',repeat('c',64))$$, '42501','managed knowledge revision is sealed','active revision cannot gain chunks');
set local role service_role;
select throws_ok($$insert into public.knowledge_sources (source_key,logical_key,title,source_url,publisher,audience,license_notes,retrieved_at,content_hash)
 values ('tap-service.r1','tap-service','Synthetic raw source','https://www.nidcr.nih.gov/health-info/dry-mouth',
 'Synthetic SQL test','public','synthetic test',now(),repeat('d',64))$$,
 '42501','managed records require a restricted operation','service role can only insert legacy corpus fixtures');
reset role;

select throws_ok($$update public.knowledge_chunks set content='changed' where id='51200000-0000-4000-8000-000000000001'$$,
 '42501','knowledge_chunks is append-only','immutable evidence for old published snapshots');
select throws_ok($$update public.knowledge_sources set audience='staff_only' where id='51100000-0000-4000-8000-000000000001'$$,
 '42501','managed knowledge revision is immutable','revision metadata is immutable');

select set_config('test.education_id', private.create_education_draft(
 '51000000-0000-4000-8000-000000000001','51300000-0000-4000-8000-000000000001','dry-mouth',
 '{"title":"Synthetic fixture","summary":"Synthetic education fixture evidence sentence.","sections":[{"heading":"Overview","paragraphs":["Synthetic education fixture evidence sentence."],"citationRefs":[{"chunkId":"51200000-0000-4000-8000-000000000001","quote":"Synthetic education fixture evidence sentence."}]}]}'::jsonb
)::text,true);
select set_config('test.education_slug',(select slug from public.education_articles where id=current_setting('test.education_id')::uuid),true);
select is(public.education_public(current_setting('test.education_slug'),null,null,0),null::jsonb,'draft is absent from public projection');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":true}',true);
select throws_ok($$select public.match_knowledge(('[1'||repeat(',0',1535)||']')::vector,'mock-token-hash-v1',true,5)$$,
 '42501','knowledge unavailable','expired demo token cannot retrieve even public raw excerpts');
select throws_ok($$select public.mutate_education(current_setting('test.education_id')::uuid,'publish',1,null,null)$$,
 '42501','education unavailable','demo practice admin cannot mutate real articles');
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select chunk_id from public.match_knowledge(('[1'||repeat(',0',1535)||']')::vector,'mock-token-hash-v1',true,1)),
 '51200000-0000-4000-8000-000000000001'::uuid, 'identical live-labeled vector cannot appear in mock retrieval');
select is((select chunk_id from public.match_knowledge(('[1'||repeat(',0',1535)||']')::vector,'openai:text-embedding-3-small:1536',true,1)),
 '51200000-0000-4000-8000-000000000002'::uuid, 'identical mock vector cannot appear in OpenAI-space retrieval');
select is(public.mutate_education(current_setting('test.education_id')::uuid,'submit',1,null,null),2,'staff can submit at current version');
select is(public.mutate_education(current_setting('test.education_id')::uuid,'approve',2,null,null),3,'dentist approves the saved version');
reset role;
create function pg_temp.reject_test_education_audit() returns trigger language plpgsql as $$
begin
  if new.action='education.publish' then raise exception 'synthetic audit insertion failure'; end if;
  return new;
end;
$$;
create trigger test_education_audit_failure before insert on public.audit_logs for each row execute function pg_temp.reject_test_education_audit();
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.mutate_education(current_setting('test.education_id')::uuid,'publish',3,null,null)$$,
 'P0001','synthetic audit insertion failure','publication rolls back on audit insertion failure');
reset role;
select is((select count(*)::int from private.education_article_versions where article_id=current_setting('test.education_id')::uuid),
 3,'failed audit insertion did not create a version');
drop trigger test_education_audit_failure on public.audit_logs;
set local role authenticated;
select is(public.mutate_education(current_setting('test.education_id')::uuid,'publish',3,null,null),4,'practice administrator can publish approved version atomically');
reset role;
set local role anon;
select is(public.education_public(current_setting('test.education_slug'),null,null,0)->>'version','4','anonymous can read the published projection without private schema usage');
reset role;
update public.knowledge_sources set is_active=false where id='51100000-0000-4000-8000-000000000001';
select is(public.education_public(current_setting('test.education_slug'),null,null,0),null::jsonb,'source retirement hides prior publication immediately');
select throws_ok($$insert into public.knowledge_chunks (source_id,chunk_index,content,embedding,embedding_model,checksum)
 values ('51100000-0000-4000-8000-000000000001',1,'Added to a retired revision.',('[1'||repeat(',0',1535)||']')::vector,
 'mock-token-hash-v1',repeat('c',64))$$, '42501','managed knowledge revision is sealed','retired revision cannot gain chunks');

select throws_ok($$update public.knowledge_sources set is_active=true where id='51100000-0000-4000-8000-000000000001'$$,
 '42501','retired knowledge revision cannot be reactivated','restored permission requires a new evidence revision and approval');

select * from finish();
rollback;
