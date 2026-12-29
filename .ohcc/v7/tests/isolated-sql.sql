\set ON_ERROR_STOP on
-- Run ONLY against a disposable local/CI database with no production credentials.
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.ohcc_notifications (
 id uuid primary key default gen_random_uuid(), task_id text not null, repository text not null,
 branch text, execution text not null, sandbox text not null, detected_at timestamptz not null default now(),
 delivery text not null default 'CLAIMED', telegram_message_id bigint, is_test boolean not null default false
);
-- Fixture with the same signature and return shape as RC18, NOT the production function.
create function public.ohcc_observe_states(items jsonb,sampled_at timestamptz)
returns setof public.ohcc_notifications language plpgsql as $$
declare x jsonb; n public.ohcc_notifications%rowtype;
begin
 for x in select value from jsonb_array_elements(items) loop
  insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox,detected_at)
  values(x->>'id',x->>'repository',x->>'branch',x->>'execution',x->>'sandbox',sampled_at) returning * into n;
  return next n;
 end loop;
end $$;
\ir ../staging/P02-preferences.sql
\ir ../staging/P03-history.sql
\ir ../staging/P03-history-rpc.sql
\ir ../staging/P04-progress.sql

do $$
declare n public.ohcc_notifications%rowtype; a integer; at uuid; t text:='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; h text:=repeat('b',40); p text:=repeat('c',64);
begin
 insert into ohcc_v7_project_preferences(project_key,task_id,priority,verified_branch,verified_head) values('tctrust24/test',t,100,'main',h);
 begin
  update ohcc_v7_project_preferences set priority=0;
  raise exception 'invalid priority accepted';
 exception when check_violation then null; end;
 perform ohcc_v7_persist_page(t,jsonb_build_array(jsonb_build_object('taskId',t,'id','e1','at','2026-01-01T00:00:00Z')),null,'page1');
 begin
  perform ohcc_v7_persist_page(t,'[]',null,'wrong');
  raise exception 'invalid checkpoint accepted';
 exception when raise_exception then if sqlerrm<>'checkpoint conflict' then raise; end if; end;
 begin
  perform ohcc_v7_persist_page(t,jsonb_build_array(jsonb_build_object('taskId',t,'id','e1','at','2026-01-02T00:00:00Z')),'page1','wrong');
  raise exception 'event overwrite accepted';
 exception when raise_exception then if sqlerrm<>'event conflict' then raise; end if; end;
 if (select checkpoint from ohcc_v7_event_cursors where task_id=t)<>'page1' then raise exception 'checkpoint mutated'; end if;
 select * into n from ohcc_v7_observe_states(jsonb_build_array(jsonb_build_object('id',t,'repository','tctrust24/test','branch','main','execution','FINISHED','sandbox','PAUSED')),now());
 if not exists(select 1 from ohcc_v7_stop_queue where stop_event_id=n.id::text) then raise exception 'missing transactional queue'; end if;
 insert into ohcc_v7_stop_reports(task_id,stop_event_id,report) values(t,n.id::text,'{}');
 select attempt_id into at from ohcc_v7_claim_report(t,n.id::text); if at is null then raise exception 'claim failed'; end if;
 select count(*) into a from ohcc_v7_claim_report(t,n.id::text); if a<>0 then raise exception 'duplicate claim'; end if;
 select count(*) into a from ohcc_v7_pending_stops(4); if a<>0 then raise exception 'reserved report queued again'; end if;
 if ohcc_v7_finish_report(t,n.id::text,'UNCERTAIN','00000000-0000-4000-8000-000000000000') then raise exception 'stale attempt accepted'; end if;
 if not ohcc_v7_finish_report(t,n.id::text,'UNCERTAIN',at) then raise exception 'mark failed'; end if;
 if (select delivery from ohcc_notifications where id=n.id)<>'UNCERTAIN' then raise exception 'legacy delivery not synchronized'; end if;
 if exists(select 1 from ohcc_v7_stop_queue where stop_event_id=n.id::text) then raise exception 'queue not removed'; end if;
 insert into ohcc_v7_approved_plans(project_key,branch,plan_hash,owner_id) values('tctrust24/test','main',p,'owner');
 insert into ohcc_v7_evidence_reviews(project_key,branch,build_sha,plan_hash,criterion_id,evidence_path,evidence_hash,status,owner_id,independently_attested)
 values('tctrust24/test','main',h,p,'F01','qa.txt',p,'PASS','owner',true);
 if has_table_privilege('anon','public.ohcc_v7_evidence_reviews','INSERT') or has_function_privilege('authenticated','public.ohcc_v7_claim_report(text,text)','EXECUTE') then raise exception 'public write access'; end if;
 raise notice 'PASS P02 P03 P04 schema/regression fixture';
end $$;
rollback;
