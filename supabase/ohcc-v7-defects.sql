-- OHCC 7.0 defect registry (G01-G10).
-- One row per defect; the number is unique inside a project and is assigned by the
-- product, never by the database default, so the registry stays gap free.
create table if not exists ohcc_v7_defects (
  project_id text        not null,
  number     text        not null check (number ~ '^[0-9]{4,}$'),
  state      text        not null check (state in ('OPEN','ASSIGNED','FIXED','VERIFIED','IN_BUILD','CLOSED','REOPENED')),
  payload    jsonb       not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (project_id, number)
);

create index if not exists ohcc_v7_defects_state_idx on ohcc_v7_defects (project_id, state);

-- The payload is the single source of truth for the state machine; the columns exist
-- for listing and constraints only. A mismatch is refused.
alter table ohcc_v7_defects
  drop constraint if exists ohcc_v7_defects_state_matches_payload;
alter table ohcc_v7_defects
  add constraint ohcc_v7_defects_state_matches_payload
  check ((payload->>'state') is not distinct from state) not valid;

alter table ohcc_v7_defects enable row level security;

-- New writes may never claim inclusion or closure without the server's immutable
-- archive/source pins. NOT VALID preserves historical rows until reviewed;
-- existing unproved rows can be reopened, not silently marked verified.
alter table ohcc_v7_defects drop constraint if exists ohcc_v7_defects_verified_build;
alter table ohcc_v7_defects add constraint ohcc_v7_defects_verified_build check (
  state not in ('IN_BUILD','CLOSED') or coalesce((
    payload->'build'->>'channel' = 'TEST'
    and payload->'build'->>'buildSha' = payload->'build'->>'testedCommit'
    and payload->'build'->>'testedCommit' ~ '^[a-f0-9]{40}$'
    and payload->'build'->>'artifactCommit' ~ '^[a-f0-9]{40}$'
    and payload->'build'->>'artifactCommit' <> payload->'build'->>'testedCommit'
    and payload->'build'->>'sourceSha256' ~ '^[a-f0-9]{64}$'
    and payload->'build'->>'artifactSha256' ~ '^[a-f0-9]{64}$'
    and payload->'build'->>'version' ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
    and jsonb_typeof(payload->'build'->'crc32') = 'number'
    and jsonb_typeof(payload->'build'->'files') = 'number'
    and case when payload->'build'->>'crc32' ~ '^[0-9]{1,10}$' then (payload->'build'->>'crc32')::numeric between 0 and 4294967295 else false end
    and case when payload->'build'->>'files' ~ '^[0-9]{1,5}$' then (payload->'build'->>'files')::numeric between 1 and 10000 else false end
  ),false)
) not valid;

-- G03: the number is handed out by the database, so two simultaneous defects can never
-- share one and the counter survives a restart. Five digits are kept as they are.
create table if not exists ohcc_v7_defect_counters (
  project_id text    primary key,
  last       integer not null default 0 check (last >= 0)
);

create or replace function ohcc_v7_next_defect_number(p_project text) returns text
language plpgsql security definer set search_path = pg_catalog, public as $$
declare n integer;
begin
  if p_project is null or p_project = '' then raise exception 'DEFECT_PROJECT_REQUIRED'; end if;
  insert into ohcc_v7_defect_counters(project_id, last) values (p_project, 1)
  on conflict (project_id) do update set last = ohcc_v7_defect_counters.last + 1
  returning last into n;
  return case when n < 1000 then lpad(n::text, 4, '0') else n::text end;
end $$;

-- Existing rows keep their numbers; the counter starts above them.
insert into ohcc_v7_defect_counters(project_id, last)
select project_id, max(number::bigint)::integer from ohcc_v7_defects group by project_id
on conflict (project_id) do update set last = greatest(ohcc_v7_defect_counters.last, excluded.last);

revoke all on function ohcc_v7_next_defect_number(text) from public;
-- The API role may not exist on a bare database; the grants follow the role when it does.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function ohcc_v7_next_defect_number(text) to service_role';
    execute 'grant all on ohcc_v7_defect_counters to service_role';
  end if;
end $$;

-- E07: a long developer answer is stored whole as its own artifact, addressed by task and
-- pinned by SHA256; the panel keeps a capped copy and links here for the exact characters.
create table if not exists ohcc_v7_answer_artifacts (
  task_id    text       primary key,
  sha256     text       not null check (sha256 ~ '^[a-f0-9]{64}$'),
  chars      integer    not null check (chars > 0),
  payload    jsonb      not null,
  body       text       not null,
  created_at timestamptz not null default now()
);

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on ohcc_v7_answer_artifacts to service_role';
  end if;
end $$;

-- E07: an answer longer than the 64 KiB request body arrives in parts and is assembled here.
create table if not exists ohcc_v7_answer_parts (
  task_id text    not null,
  seq     integer not null check (seq >= 1),
  of      integer not null check (of >= 1),
  body    text    not null,
  primary key (task_id, seq)
);

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on ohcc_v7_answer_parts to service_role';
  end if;
end $$;

-- Security gate: these tables are server-only. Supabase default grants can expose
-- a new public table to anon/authenticated; RLS plus explicit revocation fails closed.
revoke all on table public.ohcc_v7_defects from public;
alter table public.ohcc_v7_defect_counters enable row level security;
revoke all on table public.ohcc_v7_defect_counters from public;
alter table public.ohcc_v7_answer_artifacts enable row level security;
revoke all on table public.ohcc_v7_answer_artifacts from public;
alter table public.ohcc_v7_answer_parts enable row level security;
revoke all on table public.ohcc_v7_answer_parts from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.ohcc_v7_defects from anon';
    execute 'revoke all on table public.ohcc_v7_defect_counters from anon';
    execute 'revoke all on table public.ohcc_v7_answer_artifacts from anon';
    execute 'revoke all on table public.ohcc_v7_answer_parts from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.ohcc_v7_defects from authenticated';
    execute 'revoke all on table public.ohcc_v7_defect_counters from authenticated';
    execute 'revoke all on table public.ohcc_v7_answer_artifacts from authenticated';
    execute 'revoke all on table public.ohcc_v7_answer_parts from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.ohcc_v7_defects to service_role';
    execute 'grant select, insert, update, delete on table public.ohcc_v7_defect_counters to service_role';
    execute 'grant select, insert, update, delete on table public.ohcc_v7_answer_artifacts to service_role';
    execute 'grant select, insert, update, delete on table public.ohcc_v7_answer_parts to service_role';
  end if;
end $$;
