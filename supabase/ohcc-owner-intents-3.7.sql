begin;
create table if not exists public.ohcc_owner_intents (
 id uuid primary key default gen_random_uuid(), owner_id text not null,
 task_id text not null check(task_id ~ '^[0-9a-f]{32}$'),
 route_task_id uuid not null, project_id text not null, repository text not null, branch text not null,
 generation bigint not null, head_sha text, command text not null,
 body text not null check(length(body) between 1 and 12000),
 route_scope text not null check(route_scope in ('EDS','OHCC')),
 locks_attested boolean not null default false, live_zero boolean not null default false,
 status text not null default 'PENDING' check(status in ('PENDING','REGISTERED','EXPIRED')),
 detail text, approval_id uuid,
 created_at timestamptz not null default now(), valid_until timestamptz not null,
 updated_at timestamptz not null default now()
);
alter table public.ohcc_owner_intents enable row level security;
revoke all on public.ohcc_owner_intents from public,anon,authenticated;
grant select,insert,update on public.ohcc_owner_intents to service_role;
-- Ordinary registration into the existing EDS approval queue, not a bypass or modification of EDS.
create or replace function public.ohcc_register_eds_intent(p_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare i public.ohcc_owner_intents%rowtype; r public.eds_v6_routes%rowtype;
 a public.eds_v6_approved%rowtype; v_id uuid;
begin
 if current_user<>'service_role' then return jsonb_build_object('status','FORBIDDEN'); end if;
 select * into i from public.ohcc_owner_intents where id=p_id for update;
 if not found or i.route_scope<>'EDS' or i.valid_until<=now() then return jsonb_build_object('status','INTENT_EXPIRED'); end if;
 if i.status='REGISTERED' then return jsonb_build_object('status','REGISTERED','approval_id',i.approval_id);end if;
 select * into r from public.eds_v6_routes where project_id=i.project_id for share;
 if not found or r.task_id<>i.route_task_id or r.repository<>i.repository or r.branch<>i.branch or r.generation<>i.generation or r.head_sha is distinct from i.head_sha then return jsonb_build_object('status','SOURCE_CHANGED');end if;
 if r.stop_gate is distinct from false or r.auto_enabled is distinct from true or r.priority<=0 or coalesce(r.restriction,'HOLD')~* '(STOP-GATE|\mHOLD\M)' or r.project_id in ('FA','EDC') then return jsonb_build_object('status','PROTECTED');end if;
 if not exists(select 1 from public.eds_v6_config where key='authority' and value='"APPROVED_ONLY"'::jsonb) or not exists(select 1 from public.eds_v6_config where key='dispatch_enabled' and value='true'::jsonb) or not exists(select 1 from public.eds_v6_config where key='approved_direct' and value='true'::jsonb) then return jsonb_build_object('status','DISPATCH_DISABLED');end if;
 if exists(select 1 from public.eds_v6_inbox where project_id=r.project_id and status in ('CLAIMED','SENDING','ACCEPTED','UNCERTAIN','RUNNING')) or r.execution_status in ('RUNNING','STARTING','WAITING_FOR_CONFIRMATION','AWAITING_CONFIRMATION') or r.sandbox_status='STARTING' then return jsonb_build_object('status','ALREADY_ACTIVE');end if;
 if i.created_at<=now()-interval '6 minutes' or not i.live_zero or r.model_name is distinct from 'openhands/deepseek-v4.1-flash' or r.cost_seen is distinct from 0::numeric or r.last_observed_at is null or r.last_observed_at<=now()-interval '6 minutes' then return jsonb_build_object('status','COST_UNVERIFIED');end if;
 if not i.locks_attested then return jsonb_build_object('status','LOCKS_NOT_ATTESTED');end if;
 if r.head_sha is null or r.head_sha !~ '^[0-9a-f]{40}$' or r.checked_sha is distinct from r.head_sha or not exists(select 1 from public.eds_v6_verified_sources v where v.project_id=r.project_id and v.task_id=r.task_id and v.repository=r.repository and v.branch=r.branch and v.head_sha=r.head_sha and v.panel_path=r.panel_path and v.gate=false and v.external_only=false and v.verified_at is not null) then return jsonb_build_object('status','SOURCE_UNVERIFIED');end if;
 select * into a from public.eds_v6_approved where project_id=r.project_id and generation=r.generation;
 if found then return jsonb_build_object('status','GENERATION_ALREADY_APPROVED');end if;
 insert into public.eds_v6_approved(project_id,task_id,generation,repository,branch,head_sha,model_name,body,zero_cost_verified,locks_verified,valid_until,enabled)
 values(r.project_id,r.task_id,r.generation,r.repository,r.branch,r.head_sha,r.model_name,'OHCC_COMMAND: '||i.command||E'\n'||i.body,true,true,i.valid_until,true)
 on conflict(project_id,generation) do nothing returning id into v_id;
 if v_id is null then return jsonb_build_object('status','GENERATION_ALREADY_APPROVED');end if;
 update public.ohcc_owner_intents set status='REGISTERED',approval_id=v_id,detail='EDS: утверждение зарегистрировано',updated_at=now() where id=i.id;
 return jsonb_build_object('status','REGISTERED','approval_id',v_id);
end $$;
revoke all on function public.ohcc_register_eds_intent(uuid) from public,anon,authenticated;
grant execute on function public.ohcc_register_eds_intent(uuid) to service_role;
commit;
begin;
alter table public.ohcc_owner_intents add column if not exists restriction_snapshot text;
create or replace function public.ohcc_register_eds_intent(p_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare i public.ohcc_owner_intents%rowtype; r public.eds_v6_routes%rowtype;
 a public.eds_v6_approved%rowtype; v_id uuid;
begin
 if current_user<>'service_role' then return jsonb_build_object('status','FORBIDDEN'); end if;
 select * into i from public.ohcc_owner_intents where id=p_id for update;
 if not found or i.route_scope<>'EDS' or i.valid_until<=now() then return jsonb_build_object('status','INTENT_EXPIRED'); end if;
 if i.status='REGISTERED' then return jsonb_build_object('status','REGISTERED','approval_id',i.approval_id);end if;
 select * into r from public.eds_v6_routes where project_id=i.project_id for share;
 if not found or r.task_id<>i.route_task_id or r.repository<>i.repository or r.branch<>i.branch or r.generation<>i.generation or r.head_sha is distinct from i.head_sha or r.restriction is distinct from i.restriction_snapshot then return jsonb_build_object('status','SOURCE_CHANGED');end if;
 if r.stop_gate is distinct from false or r.auto_enabled is distinct from true or r.priority<=0 or coalesce(r.restriction,'HOLD')~* '(STOP-GATE|\mHOLD\M)' or r.project_id in ('FA','EDC') then return jsonb_build_object('status','PROTECTED');end if;
 if not exists(select 1 from public.eds_v6_config where key='authority' and value='"APPROVED_ONLY"'::jsonb) or not exists(select 1 from public.eds_v6_config where key='dispatch_enabled' and value='true'::jsonb) or not exists(select 1 from public.eds_v6_config where key='approved_direct' and value='true'::jsonb) then return jsonb_build_object('status','DISPATCH_DISABLED');end if;
 if exists(select 1 from public.eds_v6_inbox where project_id=r.project_id and status in ('CLAIMED','SENDING','ACCEPTED','UNCERTAIN','RUNNING')) or r.execution_status in ('RUNNING','STARTING','WAITING_FOR_CONFIRMATION','AWAITING_CONFIRMATION') or r.sandbox_status='STARTING' then return jsonb_build_object('status','ALREADY_ACTIVE');end if;
 if i.created_at<=now()-interval '6 minutes' or not i.live_zero or r.model_name is distinct from 'openhands/deepseek-v4.1-flash' or r.cost_seen is distinct from 0::numeric or r.last_observed_at is null or r.last_observed_at<=now()-interval '6 minutes' then return jsonb_build_object('status','COST_UNVERIFIED');end if;
 if not i.locks_attested then return jsonb_build_object('status','LOCKS_NOT_ATTESTED');end if;
 if r.head_sha is null or r.head_sha !~ '^[0-9a-f]{40}$' or r.checked_sha is distinct from r.head_sha or not exists(select 1 from public.eds_v6_verified_sources v where v.project_id=r.project_id and v.task_id=r.task_id and v.repository=r.repository and v.branch=r.branch and v.head_sha=r.head_sha and v.panel_path=r.panel_path and v.gate=false and v.external_only=false and v.verified_at is not null) then return jsonb_build_object('status','SOURCE_UNVERIFIED');end if;
 select * into a from public.eds_v6_approved where project_id=r.project_id and generation=r.generation;
 if found then return jsonb_build_object('status','GENERATION_ALREADY_APPROVED');end if;
 insert into public.eds_v6_approved(project_id,task_id,generation,repository,branch,head_sha,model_name,body,zero_cost_verified,locks_verified,valid_until,enabled)
 values(r.project_id,r.task_id,r.generation,r.repository,r.branch,r.head_sha,r.model_name,'OHCC_COMMAND: '||i.command||E'\n'||i.body,true,true,i.valid_until,true)
 on conflict(project_id,generation) do nothing returning id into v_id;
 if v_id is null then return jsonb_build_object('status','GENERATION_ALREADY_APPROVED');end if;
 update public.ohcc_owner_intents set status='REGISTERED',approval_id=v_id,detail='EDS: утверждение зарегистрировано',updated_at=now() where id=i.id;
 return jsonb_build_object('status','REGISTERED','approval_id',v_id);
end $$;
revoke all on function public.ohcc_register_eds_intent(uuid) from public,anon,authenticated;
grant execute on function public.ohcc_register_eds_intent(uuid) to service_role;

commit;