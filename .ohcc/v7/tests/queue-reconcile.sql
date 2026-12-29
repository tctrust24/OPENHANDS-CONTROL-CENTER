-- Disposable isolated PostgreSQL only. Proves that a reserved SENDING row is never
-- resent automatically and that outage/recovery is explicit and owner-driven.
\set ON_ERROR_STOP on
delete from public.ohcc_v7_stop_queue where task_id='queue-qa';
delete from public.ohcc_v7_stop_reports where task_id='queue-qa';
delete from public.ohcc_notifications where task_id='queue-qa';

create temp table qa_ids(name text primary key, stop text not null);
insert into qa_ids(name,stop)
select 'a', id::text from public.ohcc_notifications
where task_id='queue-qa' and false;
do $$
declare n public.ohcc_notifications%rowtype;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('a',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
end $$;

-- 1. claim reserves the row with a timestamp
do $$
declare r record;
begin
 perform * from public.ohcc_v7_claim_report('queue-qa',(select stop from qa_ids where name='a'));
 select * into r from public.ohcc_v7_stop_reports where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENDING' or r.claimed_at is null then raise exception 'claim did not reserve'; end if;
end $$;
\echo PASS queue claim reserves SENDING with claimed_at

-- 2. RETRY without owner attestation is refused and changes nothing
do $$
declare refused boolean:=false; r record;
begin
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='a'),'RETRY',false);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'blind retry was allowed'; end if;
 select * into r from public.ohcc_v7_stop_reports where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENDING' then raise exception 'refused retry changed state'; end if;
end $$;
\echo PASS blind retry refused and state unchanged

-- 3. invalid decision is refused
do $$
declare refused boolean:=false;
begin
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='a'),'RESEND',true);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'invalid decision accepted'; end if;
end $$;
\echo PASS invalid decision refused

-- 4. RETRY with explicit owner attestation returns the row to PENDING and backs off
do $$
declare j jsonb; r record; q record;
begin
 j:=public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='a'),'RETRY',true);
 if (j->>'state')<>'PENDING' then raise exception 'retry did not return PENDING: %',j; end if;
 select * into r from public.ohcc_v7_stop_reports where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 select * into q from public.ohcc_v7_stop_queue where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'PENDING' or r.claimed_at is not null then raise exception 'retry state wrong'; end if;
 if q.attempts<>1 or q.retry_after<=now() then raise exception 'retry backoff missing'; end if;
end $$;
\echo PASS attested retry returns PENDING with backoff

-- 5. reconciliation does nothing on a non-SENDING row
do $$
declare j jsonb;
begin
 j:=public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='a'),'CONFIRM_SENT',false);
 if (j->>'ok')::boolean then raise exception 'reconciled a PENDING row'; end if;
 if (j->>'state')<>'PENDING' then raise exception 'unexpected state %',j; end if;
end $$;
\echo PASS reconciliation ignores non-SENDING rows

-- 6. CONFIRM_SENT closes the row, the notice and the queue item
do $$
declare j jsonb; r record; n public.ohcc_notifications%rowtype; c integer;
begin
 perform * from public.ohcc_v7_claim_report('queue-qa',(select stop from qa_ids where name='a'));
 j:=public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='a'),'CONFIRM_SENT',false);
 if (j->>'state')<>'SENT' then raise exception 'confirm did not close: %',j; end if;
 select * into r from public.ohcc_v7_stop_reports where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 select * into n from public.ohcc_notifications where id=(select stop from qa_ids where name='a')::uuid;
 select count(*) into c from public.ohcc_v7_stop_queue where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENT' or n.delivery<>'SENT' or c<>0 then raise exception 'confirm left residue'; end if;
end $$;
\echo PASS owner confirm closes report notice and queue

-- 7. Telegram outage: ambiguous send is recorded as UNCERTAIN and never retried
do $$
declare n public.ohcc_notifications%rowtype; ok boolean;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('b',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 perform * from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 ok:=public.ohcc_v7_finish_report('queue-qa',n.id::text,'UNCERTAIN');
 if not ok then raise exception 'uncertain outcome not recorded'; end if;
 if (select delivery from public.ohcc_v7_stop_reports where stop_event_id=n.id::text)<>'UNCERTAIN' then raise exception 'state not UNCERTAIN'; end if;
 if (select count(*) from public.ohcc_v7_stop_queue where stop_event_id=n.id::text)<>0 then raise exception 'uncertain row stayed queued'; end if;
 if (select count(*) from public.ohcc_v7_pending_stops(20) where stop_event_id=n.id::text)<>0 then raise exception 'uncertain row is pending again'; end if;
end $$;
\echo PASS ambiguous send becomes UNCERTAIN and leaves the queue

-- 8. Recovery: a new stop after the outage is delivered normally
do $$
declare n public.ohcc_notifications%rowtype; ok boolean;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('c',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 if not exists(select 1 from public.ohcc_v7_pending_stops(20) where stop_event_id=n.id::text) then raise exception 'recovered stop not pending'; end if;
 perform * from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 ok:=public.ohcc_v7_finish_report('queue-qa',n.id::text,'SENT');
 if not ok then raise exception 'recovered send not recorded'; end if;
 if (select delivery from public.ohcc_v7_stop_reports where stop_event_id=n.id::text)<>'SENT' then raise exception 'recovered state wrong'; end if;
end $$;
\echo PASS recovery after outage delivers a new stop

-- 9. SENDING is never reclaimed by the pending query, even when stale
do $$
declare n public.ohcc_notifications%rowtype;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('d',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice,retry_after) values('queue-qa',n.id::text,to_jsonb(n),now()-interval '1 hour');
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 perform * from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 update public.ohcc_v7_stop_reports set claimed_at=now()-interval '2 hours' where stop_event_id=n.id::text;
 if exists(select 1 from public.ohcc_v7_pending_stops(20) where stop_event_id=n.id::text) then raise exception 'stale SENDING was reclaimed'; end if;
end $$;
\echo PASS stale SENDING is never reclaimed automatically

-- 10. Cleanup keeps the isolated database free of test rows
delete from public.ohcc_v7_stop_queue where task_id='queue-qa';
delete from public.ohcc_v7_stop_reports where task_id='queue-qa';
delete from public.ohcc_notifications where task_id='queue-qa';
\echo PASS queue reconciliation leaves no test rows
