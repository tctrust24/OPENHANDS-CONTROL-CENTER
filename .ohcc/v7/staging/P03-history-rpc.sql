-- Staging only. Apply after P03-history.sql and owner acceptance.
create or replace function public.ohcc_v7_persist_page(p_task text,p_events jsonb,p_old text,p_next text)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare current_cursor text; e jsonb;
begin
 if p_task is null or p_task='' or p_next is null or p_next='' or jsonb_typeof(p_events) is distinct from 'array' then raise exception 'invalid page'; end if;
 insert into ohcc_v7_event_cursors(task_id) values(p_task) on conflict do nothing;
 select checkpoint into current_cursor from ohcc_v7_event_cursors where task_id=p_task for update;
 if current_cursor is distinct from p_old then raise exception 'checkpoint conflict'; end if;
 for e in select value from jsonb_array_elements(p_events) loop
  if e->>'taskId' is distinct from p_task or coalesce(e->>'id','')='' then raise exception 'invalid event identity'; end if;
  insert into ohcc_v7_events(task_id,event_id,occurred_at,payload) values(p_task,e->>'id',(e->>'at')::timestamptz,e) on conflict do nothing;
  if exists(select 1 from ohcc_v7_events where task_id=p_task and event_id=e->>'id' and payload is distinct from e) then raise exception 'event conflict'; end if;
 end loop;
 update ohcc_v7_event_cursors set checkpoint=p_next,updated_at=now() where task_id=p_task;
end $$;
create or replace function public.ohcc_v7_claim_report(p_task text,p_stop text)
returns setof public.ohcc_v7_stop_reports language sql security invoker set search_path=public,pg_temp as $$
 update ohcc_v7_stop_reports set delivery='SENDING',claimed_at=now(),attempt_id=gen_random_uuid(),claim_count=claim_count+1,delivery_error=null
 where task_id=p_task and stop_event_id=p_stop and delivery='PENDING' returning *;
$$;
revoke all on function public.ohcc_v7_persist_page(text,jsonb,text,text),public.ohcc_v7_claim_report(text,text) from public,anon,authenticated;
grant execute on function public.ohcc_v7_persist_page(text,jsonb,text,text),public.ohcc_v7_claim_report(text,text) to service_role;

-- Wrapper around the existing RC18 observation function, verified signature:
-- public.ohcc_observe_states(jsonb,timestamptz) returns setof ohcc_notifications.
-- The old observation and the new delivery queue commit together.
create table public.ohcc_v7_stop_queue (
 task_id text not null, stop_event_id text not null, notice jsonb not null,
 created_at timestamptz not null default now(), retry_after timestamptz not null default now(), attempts integer not null default 0, primary key(task_id,stop_event_id)
);
alter table public.ohcc_v7_stop_queue enable row level security;
revoke all on public.ohcc_v7_stop_queue from public,anon,authenticated;
grant select,insert,delete on public.ohcc_v7_stop_queue to service_role;

create or replace function public.ohcc_v7_observe_states(items jsonb,sampled_at timestamptz)
returns setof public.ohcc_notifications language plpgsql security invoker set search_path=public,pg_temp as $$
declare n public.ohcc_notifications%rowtype;
begin
 for n in select * from public.ohcc_observe_states(items,sampled_at) loop
  if not n.is_test then
   insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice)
   values(n.task_id,n.id::text,to_jsonb(n)) on conflict do nothing;
  end if;
  return next n;
 end loop;
end $$;

-- Only the reserved v7 row may advance; update legacy delivery and remove the
-- corresponding queue item in the same transaction. SENDING is never reclaimed.
create or replace function public.ohcc_v7_finish_report(p_task text,p_stop text,p_state text,p_attempt uuid,p_error text default null)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if p_state not in ('SENT','UNCERTAIN') then raise exception 'invalid delivery outcome'; end if;
 -- Compare-and-set on the reservation: a stale worker holding an old attempt id
 -- can never complete a newer reservation.
 if p_attempt is null then raise exception 'attempt id required'; end if;
 update public.ohcc_v7_stop_reports set delivery=p_state,claimed_at=null,attempt_id=null,delivery_error=left(p_error,500)
 where task_id=p_task and stop_event_id=p_stop and delivery='SENDING' and attempt_id=p_attempt;
 if not found then return false; end if;
 update public.ohcc_notifications set delivery=p_state where id::text=p_stop and task_id=p_task and not is_test;
 if not found then raise exception 'notice missing'; end if;
 delete from public.ohcc_v7_stop_queue where task_id=p_task and stop_event_id=p_stop;
 return true;
end $$;
revoke all on function public.ohcc_v7_observe_states(jsonb,timestamptz),public.ohcc_v7_finish_report(text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.ohcc_v7_observe_states(jsonb,timestamptz),public.ohcc_v7_finish_report(text,text,text,uuid,text) to service_role;
create or replace function public.ohcc_v7_pending_stops(p_limit integer)
returns setof public.ohcc_v7_stop_queue language sql security invoker set search_path=public,pg_temp as $$
 select q.* from public.ohcc_v7_stop_queue q
 left join public.ohcc_v7_stop_reports r using(task_id,stop_event_id)
 where (r.delivery is null or r.delivery='PENDING') and q.retry_after<=now()
 order by q.retry_after,q.created_at,q.stop_event_id limit least(greatest(p_limit,1),20)
$$;
revoke all on function public.ohcc_v7_pending_stops(integer) from public,anon,authenticated;
grant execute on function public.ohcc_v7_pending_stops(integer) to service_role;

-- A failed pre-delivery attempt must not starve newer reports.
create or replace function public.ohcc_v7_defer_stop(p_task text,p_stop text)
returns void language sql security invoker set search_path=public,pg_temp as $$
 update public.ohcc_v7_stop_queue q set attempts=least(attempts+1,1000),retry_after=now()+make_interval(secs=>least(900,30*(attempts+1)))
 where q.task_id=p_task and q.stop_event_id=p_stop and not exists(
  select 1 from public.ohcc_v7_stop_reports r where r.task_id=p_task and r.stop_event_id=p_stop and r.delivery<>'PENDING'
 )
$$;
revoke all on function public.ohcc_v7_defer_stop(text,text) from public,anon,authenticated;
grant execute on function public.ohcc_v7_defer_stop(text,text) to service_role;
grant update(attempts,retry_after) on public.ohcc_v7_stop_queue to service_role;

-- Owner reconciliation for a reserved SENDING row. There is no automatic path from
-- SENDING back to PENDING: only an explicit owner decision may retry, and RETRY also
-- requires the owner to attest that the message is absent from the chat.
-- Owner reconciliation for a reserved SENDING row. There is no automatic path from
-- SENDING back to PENDING, and RETRY is refused unless the reservation is proven
-- dead: the attempt id must match, the lease must have expired, and the owner must
-- attest both that the message is absent from the chat and that no worker is alive.
create or replace function public.ohcc_v7_reconcile_sending(p_task text,p_stop text,p_decision text,p_absent boolean,p_attempt uuid,p_worker_dead boolean default false)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.ohcc_v7_stop_reports%rowtype; age_seconds numeric; lease constant interval:=interval '15 minutes';
begin
 if p_decision not in ('CONFIRM_SENT','RETRY','ABANDON') then raise exception 'invalid decision'; end if;
 select * into r from public.ohcc_v7_stop_reports where task_id=p_task and stop_event_id=p_stop for update;
 if not found then return jsonb_build_object('ok',false,'state','MISSING'); end if;
 if r.delivery<>'SENDING' then return jsonb_build_object('ok',false,'state',r.delivery); end if;
 if p_attempt is null or r.attempt_id is distinct from p_attempt then raise exception 'stale attempt: reservation changed'; end if;
 age_seconds=extract(epoch from now()-coalesce(r.claimed_at,r.created_at));
 if p_decision='CONFIRM_SENT' then
  update public.ohcc_v7_stop_reports set delivery='SENT',claimed_at=null,attempt_id=null where task_id=p_task and stop_event_id=p_stop;
  update public.ohcc_notifications set delivery='SENT' where id::text=p_stop and task_id=p_task and not is_test;
  delete from public.ohcc_v7_stop_queue where task_id=p_task and stop_event_id=p_stop;
  return jsonb_build_object('ok',true,'state','SENT','age_seconds',round(age_seconds));
 elsif p_decision='RETRY' then
  if p_absent is not true then raise exception 'retry requires owner attestation that the message is absent'; end if;
  if p_worker_dead is not true then raise exception 'retry requires proof that the worker is dead'; end if;
  if now()-coalesce(r.claimed_at,r.created_at) < lease then raise exception 'lease still active: retry refused, only CONFIRM_SENT or ABANDON'; end if;
  update public.ohcc_v7_stop_reports set delivery='PENDING',claimed_at=null,attempt_id=null where task_id=p_task and stop_event_id=p_stop;
  update public.ohcc_v7_stop_queue set attempts=least(attempts+1,1000),retry_after=now()+make_interval(secs=>60)
   where task_id=p_task and stop_event_id=p_stop;
  return jsonb_build_object('ok',true,'state','PENDING','age_seconds',round(age_seconds));
 else
  update public.ohcc_v7_stop_reports set delivery='UNCERTAIN',claimed_at=null,attempt_id=null where task_id=p_task and stop_event_id=p_stop;
  update public.ohcc_notifications set delivery='UNCERTAIN' where id::text=p_stop and task_id=p_task and not is_test;
  delete from public.ohcc_v7_stop_queue where task_id=p_task and stop_event_id=p_stop;
  return jsonb_build_object('ok',true,'state','UNCERTAIN','age_seconds',round(age_seconds));
 end if;
end $$;
revoke all on function public.ohcc_v7_reconcile_sending(text,text,text,boolean,uuid,boolean) from public,anon,authenticated;
grant execute on function public.ohcc_v7_reconcile_sending(text,text,text,boolean,uuid,boolean) to service_role;

-- Resumable stop history; staging only. Existing queue and immutable event
-- page commits share a single transaction. Enable OHCC_V7_RESUMABLE_SCAN_ENABLED
-- only after migration and acceptance; no legacy production configuration changed.
alter table public.ohcc_v7_stop_queue add column scan_revision integer not null default 0 check(scan_revision>=0), add column scan_state jsonb;
grant update(scan_revision,scan_state) on public.ohcc_v7_stop_queue to service_role;
create or replace function public.ohcc_v7_persist_stop_scan(p_task text,p_stop text,p_events jsonb,p_old text,p_next text,p_revision integer,p_state jsonb)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare actual integer;
begin
 if p_revision is null or p_revision<0 or jsonb_typeof(p_state) is distinct from 'object' or p_state->>'schema' is distinct from 'ohcc.stop-scan.v1' or p_state->>'taskId' is distinct from p_task or p_state->>'stopId' is distinct from p_stop or octet_length(p_state::text)>1500000 then raise exception 'invalid scan state'; end if;
 select scan_revision into actual from ohcc_v7_stop_queue where task_id=p_task and stop_event_id=p_stop for update;
 if not found or actual is distinct from p_revision then raise exception 'scan revision conflict'; end if;
 if exists(select 1 from ohcc_v7_stop_reports where task_id=p_task and stop_event_id=p_stop) then raise exception 'report already built'; end if;
 perform public.ohcc_v7_persist_page(p_task,p_events,p_old,p_next);
 update ohcc_v7_stop_queue set scan_revision=scan_revision+1,scan_state=p_state where task_id=p_task and stop_event_id=p_stop;
end $$;
create or replace function public.ohcc_v7_count_observed(p_task text,p_cutoff timestamptz)
returns bigint language sql stable security invoker set search_path=public,pg_temp as $$
 select count(*) from public.ohcc_v7_events where task_id=p_task and occurred_at<=p_cutoff;
$$;
revoke all on function public.ohcc_v7_persist_stop_scan(text,text,jsonb,text,text,integer,jsonb),public.ohcc_v7_count_observed(text,timestamptz) from public,anon,authenticated;
grant execute on function public.ohcc_v7_persist_stop_scan(text,text,jsonb,text,text,integer,jsonb),public.ohcc_v7_count_observed(text,timestamptz) to service_role;
