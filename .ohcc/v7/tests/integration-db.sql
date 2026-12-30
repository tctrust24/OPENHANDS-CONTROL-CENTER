\set ON_ERROR_STOP on
-- ONLY disposable, loopback-only PostgreSQL. Supabase service role fixture.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
create table public.ohcc_notifications (
 id uuid primary key default gen_random_uuid(), task_id text not null, repository text not null,
 branch text, execution text not null, sandbox text not null, detected_at timestamptz not null default now(),
 delivery text not null default 'CLAIMED', telegram_message_id bigint, is_test boolean not null default false
);
grant select,insert,update on public.ohcc_notifications to service_role;
-- Legacy observation double, deliberately one stop per fixture task/terminal state.
create function public.ohcc_observe_states(items jsonb,sampled_at timestamptz)
returns setof public.ohcc_notifications language plpgsql as $$
declare x jsonb; n public.ohcc_notifications%rowtype;
begin
 for x in select value from jsonb_array_elements(items) loop
  if not exists(select 1 from public.ohcc_notifications where task_id=x->>'id' and execution=x->>'execution') then
   insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox,detected_at)
   values(x->>'id',x->>'repository',x->>'branch',x->>'execution',x->>'sandbox',sampled_at) returning * into n;
   return next n;
  end if;
 end loop;
end $$;
grant execute on function public.ohcc_observe_states(jsonb,timestamptz) to service_role;
\ir ../staging/P02-preferences.sql
\ir ../staging/P03-history.sql
\ir ../staging/P03-history-rpc.sql
\ir ../staging/P04-progress.sql
