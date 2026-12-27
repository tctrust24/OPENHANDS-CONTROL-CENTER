begin;
create table if not exists public.ohcc_monitor_config (
 id integer primary key check(id=1), secret text not null, last_scan timestamptz, scanned integer not null default 0
);
insert into public.ohcc_monitor_config(id,secret) values (1,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')) on conflict do nothing;
create table if not exists public.ohcc_monitor_state (
 task_id text primary key check(task_id ~ '^[0-9a-f]{32}$'), repository text not null, branch text, execution text not null, sandbox text not null, active_seen boolean not null, checked_at timestamptz not null default now()
);
create table if not exists public.ohcc_notifications (
 id uuid primary key default gen_random_uuid(), task_id text not null, repository text not null, branch text, execution text not null, sandbox text not null, detected_at timestamptz not null default now(), delivery text not null default 'CLAIMED' check(delivery in ('CLAIMED','SENT','UNCERTAIN')), telegram_message_id bigint, is_test boolean not null default false
);
alter table public.ohcc_monitor_config enable row level security;
alter table public.ohcc_monitor_state enable row level security;
alter table public.ohcc_notifications enable row level security;
revoke all on public.ohcc_monitor_config,public.ohcc_monitor_state,public.ohcc_notifications from public,anon,authenticated;
grant select,insert,update on public.ohcc_monitor_config,public.ohcc_monitor_state,public.ohcc_notifications to service_role;
create or replace function public.ohcc_observe_states(items jsonb, sampled_at timestamptz)
returns setof public.ohcc_notifications language plpgsql security invoker set search_path=public,pg_temp as $$
declare p record; old public.ohcc_monitor_state%rowtype; was_active boolean; is_active boolean; is_terminal boolean; n public.ohcc_notifications%rowtype;
begin
 perform 1 from public.ohcc_monitor_config where id=1 for update;
 if exists(select 1 from public.ohcc_monitor_config where id=1 and last_scan >= sampled_at) then return; end if;
 for p in select * from jsonb_to_recordset(items) as v(id text,repository text,branch text,execution text,sandbox text) where id ~ '^[0-9a-f]{32}$' and repository is not null loop
  select * into old from public.ohcc_monitor_state where task_id=p.id;
  was_active:=coalesce(old.active_seen,false);
  is_active:=p.execution in ('RUNNING','STARTING') or (p.execution='UNKNOWN' and p.sandbox in ('RUNNING','READY','STARTING'));
  is_terminal:=p.execution in ('FINISHED','STOPPED','ERROR','STUCK','PAUSED') or (p.execution='UNKNOWN' and p.sandbox='PAUSED');
  if is_terminal and was_active then
   insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox) values(p.id,p.repository,p.branch,p.execution,p.sandbox) returning * into n;
   return next n;
  end if;
  insert into public.ohcc_monitor_state(task_id,repository,branch,execution,sandbox,active_seen,checked_at)
   values(p.id,p.repository,p.branch,p.execution,p.sandbox,case when is_terminal then false when is_active then true else was_active end,sampled_at)
   on conflict(task_id) do update set repository=excluded.repository,branch=excluded.branch,execution=excluded.execution,sandbox=excluded.sandbox,active_seen=excluded.active_seen,checked_at=excluded.checked_at;
 end loop;
 update public.ohcc_monitor_config set last_scan=sampled_at,scanned=jsonb_array_length(items) where id=1;
end $$;
revoke all on function public.ohcc_observe_states(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.ohcc_observe_states(jsonb,timestamptz) to service_role;
commit;
select cron.schedule('OHCC-STOP-NOTIFICATIONS','* * * * *',$job$
select net.http_post(url:='https://aijfmwnwohsrvaggznve.supabase.co/functions/v1/openhands-control-center/monitor',
headers:=jsonb_build_object('Content-Type','application/json','X-OHCC-Monitor-Secret',(select secret from public.ohcc_monitor_config where id=1)),
body:='{}'::jsonb,timeout_milliseconds:=55000);
$job$);