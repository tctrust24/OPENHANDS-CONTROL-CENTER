-- Local test-only projection of the task rows the controller reads. It is NOT a
-- production migration: the real table comes from the deployed install script.
create table if not exists ohcc_tasks(
  task_id text primary key,
  project_key text not null,
  branch text,
  selected_branch text,
  status text,
  sandbox_status text,
  head text,
  build_sha text,
  commit_sha text,
  created_at timestamptz not null default now()
);
alter table ohcc_tasks enable row level security;
revoke all on ohcc_tasks from anon, authenticated;
grant select on ohcc_tasks to service_role;
