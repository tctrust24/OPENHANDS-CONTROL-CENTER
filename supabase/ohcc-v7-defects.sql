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
  check (payload->>'state' = state);

alter table ohcc_v7_defects enable row level security;
