-- S44: canonical transition identity. The key never depends on the caller's tool or mode, so a
-- second caller cannot mint a second claim for the same decision, and the stored decision is the
-- only thing a replay can read.
create table if not exists public.ohcc_v7_transition_claims (
  claim_id     uuid primary key default gen_random_uuid(),
  project_key  text not null,
  branch       text not null,
  phase        text not null,
  head         text not null check (head ~ '^[0-9a-f]{40}$'),
  plan_hash    text not null,
  revision     integer not null default 1 check (revision > 0),
  mode         text not null check (mode in ('MANUAL','AUTO')),
  action       text not null check (action in ('ADVANCE','WAIT','BLOCKED','HOLD')),
  code         text,
  decision     jsonb not null,
  owner_id     text not null,
  claimed_at   timestamptz not null default now(),
  unique (project_key, branch, phase, head, plan_hash, revision)
);
create index if not exists ohcc_v7_transition_claims_lookup_idx
  on public.ohcc_v7_transition_claims(project_key, branch, phase, head, plan_hash, revision desc);
alter table public.ohcc_v7_transition_claims enable row level security;
revoke all on public.ohcc_v7_transition_claims from anon, authenticated;
grant select, insert, update, delete on public.ohcc_v7_transition_claims to service_role;
