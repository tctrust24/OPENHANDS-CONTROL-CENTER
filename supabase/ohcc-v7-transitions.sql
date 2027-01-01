-- S42: persisted transition identity. One row per phase/head/tool claim, unique by construction.
create table if not exists public.ohcc_v7_transition_claims (
  claim_id      uuid primary key default gen_random_uuid(),
  project_key   text not null,
  branch        text not null,
  phase         text not null,
  head          text not null check (head ~ '^[0-9a-f]{40}$'),
  tool          text not null,
  mode          text not null check (mode in ('MANUAL','AUTO')),
  action        text not null check (action in ('ADVANCE','WAIT','BLOCKED','HOLD')),
  code          text,
  decision      jsonb not null,
  plan_hash     text,
  owner_id      text not null,
  claimed_at    timestamptz not null default now(),
  unique (project_key, branch, phase, head, tool)
);
create index if not exists ohcc_v7_transition_claims_phase_idx on public.ohcc_v7_transition_claims(project_key, branch, phase, head);
alter table public.ohcc_v7_transition_claims enable row level security;
revoke all on public.ohcc_v7_transition_claims from anon, authenticated;
grant select, insert, update, delete on public.ohcc_v7_transition_claims to service_role;
