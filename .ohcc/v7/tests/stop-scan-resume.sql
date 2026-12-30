-- Disposable PostgreSQL only. Atomic event page + scan cursor revision.
\set ON_ERROR_STOP on
begin;
insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('scan-test','stop-a','{}'),('scan-test','stop-b','{}');
create temp table scan_inputs(k text primary key, v jsonb);
insert into scan_inputs values('s1','{"schema":"ohcc.stop-scan.v1","taskId":"scan-test","stopId":"stop-a","next":"p2","done":false}'),('s2','{"schema":"ohcc.stop-scan.v1","taskId":"scan-test","stopId":"stop-a","next":"","done":true}'),('sb','{"schema":"ohcc.stop-scan.v1","taskId":"scan-test","stopId":"stop-b","next":"","done":true}'),('e1','[{"taskId":"scan-test","id":"e1","at":"2026-01-01T00:00:00Z","text":"one"}]'),('e2','[{"taskId":"scan-test","id":"e2","at":"2026-01-01T00:00:01Z","text":"two"}]');
select public.ohcc_v7_persist_stop_scan('scan-test','stop-a',(select v from scan_inputs where k='e1'),null,'scan-1',0,(select v from scan_inputs where k='s1'));
do $$ begin if (select scan_revision from public.ohcc_v7_stop_queue where task_id='scan-test' and stop_event_id='stop-a')<>1 or (select checkpoint from public.ohcc_v7_event_cursors where task_id='scan-test')<>'scan-1' or public.ohcc_v7_count_observed('scan-test','2026-01-01T00:00:00Z')<>1 then raise exception 'not atomic'; end if; end $$;
\echo PASS commits first event page and scan state together
-- A second worker with obsolete revision cannot alter any of the three records.
do $$ declare rejected boolean:=false; begin begin perform public.ohcc_v7_persist_stop_scan('scan-test','stop-a',(select v from scan_inputs where k='e2'),'scan-1','stale',0,(select v from scan_inputs where k='s2')); exception when others then rejected:=true; end; if not rejected or (select checkpoint from public.ohcc_v7_event_cursors where task_id='scan-test')<>'scan-1' or exists(select 1 from public.ohcc_v7_events where task_id='scan-test' and event_id='e2') then raise exception 'stale revision altered data'; end if; end $$;
\echo PASS stale scan revision cannot persist or advance
-- A second stop must respect the same task's event checkpoint.
do $$ declare rejected boolean:=false; begin begin perform public.ohcc_v7_persist_stop_scan('scan-test','stop-b',(select v from scan_inputs where k='e2'),null,'wrong',0,(select v from scan_inputs where k='sb')); exception when others then rejected:=true; end; if not rejected or (select scan_revision from public.ohcc_v7_stop_queue where task_id='scan-test' and stop_event_id='stop-b')<>0 then raise exception 'stale cursor advanced other stop'; end if; end $$;
\echo PASS global cursor CAS fences second stop
-- An event mismatch rolls back any successful insert earlier in the page.
do $$ declare rejected boolean:=false; begin begin perform public.ohcc_v7_persist_stop_scan('scan-test','stop-a',(select v from scan_inputs where k='e2')||'[{"taskId":"scan-test","id":"e1","at":"2026-01-01T00:00:00Z","text":"conflict"}]'::jsonb,'scan-1','bad-page',1,(select v from scan_inputs where k='s2')); exception when others then rejected:=true; end; if not rejected or (select scan_revision from public.ohcc_v7_stop_queue where task_id='scan-test' and stop_event_id='stop-a')<>1 or exists(select 1 from public.ohcc_v7_events where task_id='scan-test' and event_id='e2') then raise exception 'conflicting event altered data'; end if; end $$;
\echo PASS conflicting event rolls back entire scan page
select public.ohcc_v7_persist_stop_scan('scan-test','stop-a',(select v from scan_inputs where k='e2')||(select v from scan_inputs where k='e1'),'scan-1','scan-2',1,(select v from scan_inputs where k='s2'));
do $$ begin if public.ohcc_v7_count_observed('scan-test','2026-01-01T00:00:01Z')<>2 or public.ohcc_v7_count_observed('scan-test','2026-01-01T00:00:00Z')<>1 or (select (scan_state->>'done')::boolean from public.ohcc_v7_stop_queue where task_id='scan-test' and stop_event_id='stop-a') is distinct from true then raise exception 'resume result wrong'; end if;end $$;
\echo PASS resumed page deduplicates replay and counts observed events exactly
insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('scan-test','stop-a','{}');
do $$ declare rejected boolean:=false; begin begin perform public.ohcc_v7_persist_stop_scan('scan-test','stop-a','[]','scan-2','late',2,(select v from scan_inputs where k='s2')); exception when others then rejected:=true; end; if not rejected then raise exception 'completed report rescan allowed'; end if; end $$;
\echo PASS already-built report cannot be rescanned
-- A service role may execute; no public/anon grants.
do $$ begin if has_function_privilege('anon','public.ohcc_v7_persist_stop_scan(text,text,jsonb,text,text,integer,jsonb)','EXECUTE') or not has_function_privilege('service_role','public.ohcc_v7_persist_stop_scan(text,text,jsonb,text,text,integer,jsonb)','EXECUTE') then raise exception 'wrong privileges'; end if;end $$;
\echo PASS service role only mutation
rollback;
