-- Operator-reviewed SQL for dentassist-demo only after approval.
-- Keep admission closed during scheduler setup. Run as the approved owner.
begin;
select cron.schedule('dentassist-demo-expired', '*/5 * * * *',
  'select private.purge_expired_demos()');

-- Anonymous sign-ins without a workspace may persist after a failed challenge
-- handoff. Keep existing staff, workspace owners and recent attempted sessions.
select cron.schedule('dentassist-demo-abandoned-auth', '3,18,33,48 * * * *', $job$
do $purge$
begin
  if not pg_catalog.pg_try_advisory_xact_lock(741204) then
    return;
  end if;
  with targets as (
    select u.id from auth.users u
    where u.is_anonymous
      and u.created_at < statement_timestamp() - interval '24 hours'
      and not exists (select 1 from public.profiles p where p.id = u.id)
      and not exists (select 1 from auth.sessions s
        where s.user_id = u.id and coalesce(s.updated_at, s.created_at) >= statement_timestamp() - interval '24 hours')
    order by u.created_at, u.id limit 10
    for update skip locked
  )
  delete from auth.users u using targets t
  where u.id = t.id and u.is_anonymous
    and not exists (select 1 from public.profiles p where p.id = u.id);
end;
$purge$;
$job$);

-- Accounting rows are already anonymous after workspace cleanup. This job keeps
-- the retention window bounded even when the site has no new visitors.
select cron.schedule('dentassist-demo-ai-ledger-retention', '39 3 * * *', $job$
  delete from private.public_ai_reservations
    where actor_id = '00000000-0000-0000-0000-000000000000'::uuid
      and admitted_at < statement_timestamp() - interval '65 days';
$job$);
commit;
