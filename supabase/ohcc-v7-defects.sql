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
