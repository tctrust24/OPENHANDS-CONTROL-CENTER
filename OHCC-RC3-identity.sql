create table public.ohcc_identity_bindings (
 task_id text primary key check (task_id ~ '^[a-f0-9]{32}$'),
 repository text not null check (repository ~ '^tctrust24/[A-Za-z0-9._-]{1,100}$'),
 branch text not null check (branch ~ '^[A-Za-z0-9._/-]{1,160}$'),
 evidence_sha text not null check (evidence_sha ~ '^[a-f0-9]{40}$'),
 source text not null check (source = 'OPENHANDS_RESULT_GITHUB'),
 verified_at timestamptz not null default now()
);
alter table public.ohcc_identity_bindings enable row level security;
revoke all on table public.ohcc_identity_bindings from anon, authenticated, public;
grant select on table public.ohcc_identity_bindings to service_role;
comment on table public.ohcc_identity_bindings is 'Exact OpenHands conversation ID to repository/branch based on task report and independently corroborated GitHub commit; never grants a dispatch approval.';
insert into public.ohcc_identity_bindings(task_id,repository,branch,evidence_sha,source)
values ('671396a507cb45c8b645371a6adaa5a1','tctrust24/SOVA-SMART-CLIPBOARD','main','b196ab5828f5e522d5e233b284fd2a61f540f654','OPENHANDS_RESULT_GITHUB');