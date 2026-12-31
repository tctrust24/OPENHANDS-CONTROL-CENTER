-- Disposable isolated PostgreSQL fixture only. No production migration/deploy.
\set ON_ERROR_STOP on
create role service_role bypassrls;
create table public.ohcc_direct_policy(task_id text primary key,repository text,branch text,checked_sha text not null default '',restriction text not null default '',stop_gate boolean not null default true,exclusive_control boolean not null default false,generation bigint not null default 1,external_restriction text);
create table public.ohcc_operations(request_id uuid primary key,task_id text not null,repository text not null,command text not null,phase text not null,detail text,created_at timestamptz not null default now(),updated_at timestamptz,dispatch_started_at timestamptz,journal_version int,sandbox_id text,http_status int);
create unique index fixture_pending_repository on public.ohcc_operations(lower(repository)) where phase in ('RESERVED','ACCEPTED','UNCERTAIN');
create table public.ohcc_approvals(id uuid primary key,task_id text not null,project_id text not null,repository text not null,branch text not null,generation bigint not null,head_sha text not null,model_name text not null,command text not null,body text not null,owner_id text not null,created_at timestamptz default now(),valid_until timestamptz not null,enabled boolean not null default true,depends_on uuid);
create table public.ohcc_catalog(task_id text primary key,title text,repository text,branch text,execution text,sandbox text,last_seen timestamptz,snapshot_execution text,snapshot_sandbox text,snapshot_at timestamptz);
create table public.ohcc_identity_bindings(task_id text primary key,repository text,branch text,evidence_sha text,source text);
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
insert into public.ohcc_direct_policy(task_id,repository,branch) values
 ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','tctrust24/TestLaunch','cc7-owner-qa'),
 ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','tctrust24/TestRefuse','cc7-owner-qa'),
 ('cccccccccccccccccccccccccccccccc','tctrust24/TestChanged','cc7-owner-qa');
