-- A previously retired revision must never republish an old article by reactivation.
alter table public.knowledge_sources add column retired_at timestamptz;

create or replace function private.guard_knowledge_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
    and (to_jsonb(new) - array['is_active','retired_at']) = (to_jsonb(old) - array['is_active','retired_at'])
    and new.retired_at is not distinct from old.retired_at
  then
    if old.retired_at is not null and new.is_active then
      raise exception 'retired knowledge revision cannot be reactivated' using errcode='42501';
    end if;
    if old.is_active and not new.is_active then
      new.retired_at := statement_timestamp();
    end if;
    return new;
  end if;
  raise exception 'managed knowledge revision is immutable' using errcode='42501';
end;
$$;
