-- DentAssist AI | M1 schema verification (pgTAP). Run with: supabase test db
-- Structural checks only (tables, pgvector, RLS flags, grants, constraints, helper hardening).
-- Behavioral authorization is verified with REAL JWTs in tests/integration/rls.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(41);

-- 1. All twelve foundation tables exist
select has_table('public', t, format('table %s exists', t))
from unnest(array[
  'profiles', 'patients', 'documents', 'workflows', 'clinical_notes', 'insurance_records',
  'reviews', 'knowledge_sources', 'knowledge_chunks', 'education_articles', 'audit_logs', 'ai_runs'
]) as t;

-- 2. pgvector present and embedding is vector(1536)
select has_extension('vector', 'pgvector extension is installed');
select is(
  (select tn.nspname || '.' || t.typname || '(' || a.atttypmod || ')'
     from pg_attribute a
     join pg_type t on t.oid = a.atttypid
     join pg_namespace tn on tn.oid = t.typnamespace
    where a.attrelid = 'public.knowledge_chunks'::regclass and a.attname = 'embedding'),
  'extensions.vector(1536)',
  'knowledge_chunks.embedding is extensions.vector with 1536 dimensions');

-- 3. RLS enabled on every public table
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'every public table has RLS enabled');

-- 4. anon has no privileges on any public table; authenticated has no write privileges
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon'),
  0,
  'anon has no table privileges in public');
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'authenticated' and privilege_type <> 'SELECT'),
  0,
  'authenticated has SELECT only (no INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER)');
select is(
  (select array_agg(table_name::text order by table_name) from (
    select table_name from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'authenticated'
    union
    select table_name from information_schema.role_column_grants
      where table_schema = 'public' and grantee = 'authenticated'
  ) as grants),
  array['ai_runs', 'audit_logs', 'clinical_notes', 'documents', 'insurance_records', 'patients',
        'profiles', 'reviews', 'workflows'],
  'authenticated SELECT is limited to the foundation read tables');

-- 5. No policy grants write commands in M1
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and cmd <> 'SELECT'),
  0,
  'all public policies are SELECT-only');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('knowledge_sources', 'knowledge_chunks', 'education_articles')),
  0,
  'knowledge and education tables have no policies (default deny)');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and 'anon' = any(roles)),
  0,
  'no policy targets anon');

-- 6. SECURITY DEFINER helper hardening
select is(
  (select p.prosecdef from pg_proc p where p.oid = 'private.current_staff_role()'::regprocedure),
  true,
  'current_staff_role is SECURITY DEFINER');
select is(
  (select p.proconfig from pg_proc p where p.oid = 'private.current_staff_role()'::regprocedure),
  array['search_path=""'],
  'current_staff_role has a fixed empty search_path');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and (p.proconfig is null or not ('search_path=""' = any(p.proconfig)))),
  0,
  'no SECURITY DEFINER function lacks a fixed search_path');
select ok(not has_function_privilege('anon', 'private.current_staff_role()', 'EXECUTE'),
  'anon cannot execute current_staff_role');
select ok(not has_function_privilege('public', 'private.current_staff_role()', 'EXECUTE'),
  'PUBLIC cannot execute current_staff_role');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon has no usage on schema private');

-- 7. Key constraints
select col_is_unique('public', 'patients', array['patient_code'], 'patient_code is unique');
select col_is_unique('public', 'documents', array['object_key'], 'object_key is unique');
select col_is_unique('public', 'clinical_notes', array['workflow_id'], 'one clinical note per workflow');
select col_is_unique('public', 'insurance_records', array['workflow_id'], 'one insurance record per workflow');
select col_is_unique('public', 'workflows', array['created_by', 'workflow_type', 'idempotency_key'], 'workflow idempotency key is unique per creator and type');
select col_is_unique('public', 'knowledge_chunks', array['source_id', 'chunk_index'], 'chunk index unique per source');
select has_index('public', 'workflows', 'workflows_type_status_created_idx', 'workflow queue index exists');
select fk_ok('public', 'workflows', array['document_id', 'patient_id', 'document_type'],
             'public', 'documents', array['id', 'patient_id', 'document_type'],
             'workflow -> document FK enforces patient and type linkage');
select fk_ok('public', 'clinical_notes', array['workflow_id', 'workflow_type'],
             'public', 'workflows', array['id', 'workflow_type'],
             'clinical note -> workflow FK enforces type');
select fk_ok('public', 'insurance_records', array['workflow_id', 'workflow_type'],
             'public', 'workflows', array['id', 'workflow_type'],
             'insurance record -> workflow FK enforces type');
select is(
  (select confdeltype from pg_constraint where conname = 'reviews_workflow_id_fkey'),
  'r'::"char",
  'deleting a workflow cannot cascade-delete review history');
select has_trigger('public', 'reviews', 'reviews_append_only', 'reviews are append-only');
select has_trigger('public', 'audit_logs', 'audit_logs_append_only', 'audit logs are append-only');
select has_trigger('public', 'profiles', 'profiles_guard_protected_columns', 'profile role/activation guard exists');

select * from finish();
rollback;
