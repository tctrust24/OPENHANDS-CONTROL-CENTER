create table if not exists public.ohcc_approvals (
 id uuid primary key default gen_random_uuid(),
 task_id text not null check (task_id ~ '^[0-9a-f]{32}$'),
 project_id text not null,
 repository text not null,
 branch text not null,
 generation bigint not null,
 head_sha text not null check (head_sha ~ '^[0-9a-fA-F]{40}$'),
 model_name text not null,
 command text not null check (command in ('continue','fix','test','browser','ui','security','audit','build','resume')),
 body text not null check (length(btrim(body)) between 1 and 12000),
 owner_id text not null,
 created_at timestamptz not null default now(),
 valid_until timestamptz not null,
 enabled boolean not null default true,
 constraint ohcc_approval_expiry check (valid_until > created_at and valid_until <= created_at + interval '1 day')
);
create index if not exists ohcc_approvals_task_expiry on public.ohcc_approvals(task_id,command,valid_until) where enabled;
alter table public.ohcc_approvals enable row level security;
revoke all on public.ohcc_approvals from public, anon, authenticated;
grant select,insert,update on public.ohcc_approvals to service_role;
alter table public.ohcc_preferences add column if not exists mode text not null default 'MANUAL' check(mode in ('AUTO','MANUAL'));