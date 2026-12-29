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
 update ohcc_v7_stop_reports set delivery='SENDING' where task_id=p_task and stop_event_id=p_stop and delivery='PENDING' returning *;
$$;
revoke all on function public.ohcc_v7_persist_page(text,jsonb,text,text),public.ohcc_v7_claim_report(text,text) from public,anon,authenticated;
grant execute on function public.ohcc_v7_persist_page(text,jsonb,text,text),public.ohcc_v7_claim_report(text,text) to service_role;
