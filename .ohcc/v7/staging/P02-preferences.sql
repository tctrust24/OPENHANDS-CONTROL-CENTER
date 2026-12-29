-- P02 staging only. Do not apply before production STOP-GATE clearance.
create table if not exists public.ohcc_v7_project_preferences (
 project_key text primary key check (project_key = lower(project_key) and project_key ~ '^[a-z0-9_.-]+/[a-z0-9_.-]+$'),
 task_id text not null,
 priority integer not null check (priority between 1 and 100),
 verified_branch text not null check (length(verified_branch) between 1 and 160),
 verified_head text not null check (verified_head ~ '^[a-f0-9]{40}$'),
 updated_at timestamptz not null default now()
);
alter table public.ohcc_v7_project_preferences enable row level security;
revoke all on public.ohcc_v7_project_preferences from anon, authenticated;
grant select,insert,update on public.ohcc_v7_project_preferences to service_role;
