-- G09/K03: the build manifest that the server reads before IN_BUILD.
-- One row per channel, version and artifact; the source identity is stored
-- separately from the artifact identity so a swapped archive cannot pass.
create table if not exists ohcc_v7_builds (
  channel text not null check (channel in ('TEST','STORE')),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+'),
  tested_commit text not null check (tested_commit ~ '^[a-f0-9]{40}$'),
  source_sha256 text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  artifact_sha256 text not null check (artifact_sha256 ~ '^[a-f0-9]{64}$'),
  crc32 bigint not null check (crc32 between 0 and 4294967295),
  files integer not null check (files > 0),
  file_hashes jsonb not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  primary key (channel, version, artifact_sha256)
);

-- K03: an artifact must not be registered twice for the same channel and version.
create unique index if not exists ohcc_v7_builds_one_per_version on ohcc_v7_builds (channel, version);

-- Security gate: these tables are server-only. Supabase default grants can expose
-- a new public table to anon/authenticated; RLS plus explicit revocation fails closed.
alter table public.ohcc_v7_builds enable row level security;
revoke all on table public.ohcc_v7_builds from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.ohcc_v7_builds from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.ohcc_v7_builds from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.ohcc_v7_builds to service_role';
  end if;
end $$;
