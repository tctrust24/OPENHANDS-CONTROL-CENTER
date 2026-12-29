-- Staging only; do not apply before production acceptance.
create table public.ohcc_v7_events (
 task_id text not null, event_id text not null, occurred_at timestamptz not null,
 payload jsonb not null, primary key(task_id,event_id)
);
create table public.ohcc_v7_event_cursors (
 task_id text primary key, checkpoint text, updated_at timestamptz not null default now()
);
create table public.ohcc_v7_stop_reports (
 task_id text not null, stop_event_id text not null, report jsonb not null,
 delivery text not null default 'PENDING' check(delivery in ('PENDING','SENDING','SENT','UNCERTAIN')),
 claimed_at timestamptz, attempt_id uuid, claim_count integer not null default 0, delivery_error text,
 created_at timestamptz not null default now(), primary key(task_id,stop_event_id)
);
alter table public.ohcc_v7_events enable row level security;
alter table public.ohcc_v7_event_cursors enable row level security;
alter table public.ohcc_v7_stop_reports enable row level security;
revoke all on public.ohcc_v7_events,public.ohcc_v7_event_cursors,public.ohcc_v7_stop_reports from anon,authenticated;
grant select,insert,update on public.ohcc_v7_events,public.ohcc_v7_event_cursors,public.ohcc_v7_stop_reports to service_role;
