-- P04 staging only; never apply before release approval.
create table public.ohcc_v7_progress (
 project_key text not null, build_sha text not null check(build_sha ~ '^[a-f0-9]{40}$'),
 plan_signature text not null, snapshot jsonb not null,
 recorded_at timestamptz not null default now(),
 branch text not null, primary key(project_key,branch,build_sha,recorded_at)
);
alter table public.ohcc_v7_progress enable row level security;
revoke all on public.ohcc_v7_progress from anon,authenticated;
grant select,insert on public.ohcc_v7_progress to service_role;

-- Only the owner-authenticated server may create these records; never trust a
-- developer's self-asserted independent flag or an unapproved denominator.
create table public.ohcc_v7_approved_plans (
 project_key text not null, branch text not null, plan_hash text not null check(plan_hash ~ '^[a-f0-9]{64}$'),
 owner_id text not null, approved_at timestamptz not null default now(), primary key(project_key,branch,plan_hash)
);
create table public.ohcc_v7_evidence_reviews (
 review_id uuid primary key default gen_random_uuid(), project_key text not null, branch text not null,
 build_sha text not null check(build_sha ~ '^[a-f0-9]{40}$'),
 plan_hash text not null check(plan_hash ~ '^[a-f0-9]{64}$'), criterion_id text not null,
 evidence_path text not null, evidence_hash text not null check(evidence_hash ~ '^[a-f0-9]{64}$'),
 status text not null check(status in ('PASS','FAIL')), owner_id text not null,
 independently_attested boolean not null check(independently_attested),
 reviewed_at timestamptz not null default now(),
 unique(project_key,branch,build_sha,plan_hash,criterion_id,evidence_path,evidence_hash,status,owner_id),
 foreign key(project_key,branch,plan_hash) references public.ohcc_v7_approved_plans(project_key,branch,plan_hash)
);
alter table public.ohcc_v7_approved_plans enable row level security;
alter table public.ohcc_v7_evidence_reviews enable row level security;
revoke all on public.ohcc_v7_approved_plans,public.ohcc_v7_evidence_reviews from public,anon,authenticated;
grant select,insert on public.ohcc_v7_approved_plans,public.ohcc_v7_evidence_reviews to service_role;
create index ohcc_v7_review_lookup on public.ohcc_v7_evidence_reviews(project_key,branch,build_sha,plan_hash,criterion_id,reviewed_at desc);
