begin read only;
select
  count(*) filter (where expires_at > statement_timestamp()) as active,
  count(*) filter (where expires_at <= statement_timestamp()) as expired,
  count(*) filter (where expires_at <= statement_timestamp() - interval '1 hour') as cleanup_backlog
from private.demo_sessions;

select j.jobname, j.active,
       max(r.end_time) filter (where r.status = 'succeeded') as last_success
from cron.job j left join cron.job_run_details r on r.jobid = j.jobid
where j.jobname in ('dentassist-demo-expired', 'dentassist-demo-abandoned-auth')
group by j.jobname, j.active;

select usename, state, count(*) as connections
from pg_stat_activity
where usename in ('dentassist_m2_staff', 'dentassist_m2_demo')
group by usename, state;
rollback;

-- Public live spend aggregates for the operator. Never expose as visitor telemetry.
select enabled, daily_attempt_limit, daily_limit, monthly_limit from private.public_ai_control where singleton;
select date_trunc('day', admitted_at, 'UTC') as utc_day,
  count(*) as admitted,
  count(*) filter (where not completed) as uncertain,
  sum(charge) as charge_or_reservation_nanodollars
from private.public_ai_reservations
where admitted_at >= date_trunc('month', statement_timestamp(), 'UTC')
group by 1 order by 1 desc;
