alter table public.ohcc_approvals add column if not exists depends_on uuid;
create index if not exists ohcc_approvals_followup_idx on public.ohcc_approvals(depends_on) where depends_on is not null;
