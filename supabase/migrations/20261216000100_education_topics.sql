create or replace function private.create_education_draft(actor uuid, request_key uuid, topic text, payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform 1 from public.profiles p where p.id=actor and p.is_active and private.demo_scope_allows(actor,actor)
    and not exists (select 1 from private.demo_sessions d where d.actor_id=actor) for share;
  if not found then raise exception 'education unavailable' using errcode = '42501'; end if;
  if request_key is null or topic is null or topic not in ('oral-hygiene','dry-mouth','dental-sealants','fluoride',
    'tooth-decay', 'gum-disease', 'diabetes', 'oral-cancer') then
    raise exception 'invalid topic' using errcode = '22023'; end if;
  perform private.assert_education_content(payload);
  insert into public.education_articles(slug,title,category,generated_content,created_by,draft_key)
    values(topic||'-'||gen_random_uuid(),payload->>'title',topic,payload,actor,request_key)
    on conflict (created_by,draft_key) do nothing returning id into result_id;
  if not found then
    select a.id into result_id from public.education_articles a
      where a.created_by=actor and a.draft_key=request_key and a.category=topic;
    if not found then raise exception 'different draft topic' using errcode='55000'; end if;
    return result_id;
  end if;
  insert into private.education_article_versions(article_id,version,actor_id,action,status,content)
    values(result_id,1,actor,'create','draft',payload);
  insert into public.audit_logs(actor_id,action,resource_type,resource_id,new_version)
    values(actor,'education.create','education_article',result_id,1);
  return result_id;
end;
$$;
revoke all on function private.create_education_draft(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function private.create_education_draft(uuid,uuid,text,jsonb) to dentassist_clinical_writer;
