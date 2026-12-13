-- Bind the private function at definition time. Anonymous callers need EXECUTE on
-- the projection only and never receive USAGE on the private schema.
create or replace function public.education_public(article_slug text, search_text text, article_category text, page_offset integer)
returns jsonb language sql stable security invoker set search_path = ''
begin atomic
  select private.education_public(article_slug,search_text,article_category,page_offset);
end;

create function private.education_request_replay(request_key uuid, topic text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  existing record;
begin
  if not private.knowledge_staff() then raise exception 'education unavailable' using errcode='42501'; end if;
  select a.id,a.category into existing from public.education_articles a where a.created_by=auth.uid() and a.draft_key=request_key;
  if not found then return null; end if;
  if existing.category <> topic then raise exception 'different draft topic' using errcode='55000'; end if;
  return existing.id;
end;
$$;
create function public.education_request_replay(request_key uuid, topic text) returns uuid
language sql stable security invoker set search_path = '' as $$
  select private.education_request_replay(request_key,topic);
$$;
revoke all on function private.education_request_replay(uuid,text), public.education_request_replay(uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function private.education_request_replay(uuid,text), public.education_request_replay(uuid,text) to authenticated;
