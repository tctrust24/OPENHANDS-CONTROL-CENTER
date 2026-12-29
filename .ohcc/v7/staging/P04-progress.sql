-- P04 staging only; never apply before release approval.
create table public.ohcc_v7_progress (
 project_key text not null, build_sha text not null check(build_sha ~ '^[a-f0-9]{40}$'),
 plan_signature text not null, snapshot jsonb not null,
 recorded_at timestamptz not null default now(),
 primary key(project_key,build_sha,recorded_at)
);
alter table public.ohcc_v7_progress enable row level security;
revoke all on public.ohcc_v7_progress from anon,authenticated;
grant select,insert on public.ohcc_v7_progress to service_role;
