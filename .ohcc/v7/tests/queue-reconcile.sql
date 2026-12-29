-- Disposable isolated PostgreSQL only. Proves attempt fencing: a stale worker can
-- neither complete nor release a newer reservation, and a reserved SENDING row is
-- never resent automatically without proof that the reservation is dead.
\set ON_ERROR_STOP on
delete from public.ohcc_v7_stop_queue where task_id='queue-qa';
delete from public.ohcc_v7_stop_reports where task_id='queue-qa';
delete from public.ohcc_notifications where task_id='queue-qa';

create temp table qa_ids(name text primary key, stop text not null);
do $$
declare n public.ohcc_notifications%rowtype;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('a',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
end $$;
create temp table qa_attempt(name text primary key, attempt uuid not null);

-- 1. claim reserves the row with a timestamp, an attempt id and a claim counter
do $$
declare r record;
begin
 insert into qa_attempt select 'a1', attempt_id from public.ohcc_v7_claim_report('queue-qa',(select stop from qa_ids where name='a'));
 select * into r from public.ohcc_v7_stop_reports where task_id='queue-qa' and stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENDING' or r.claimed_at is null or r.attempt_id is null or r.claim_count<>1 then
  raise exception 'claim did not fence the reservation: %',r; end if;
end $$;
\echo PASS claim reserves SENDING with claimed_at attempt_id and claim_count

-- 2. a second worker cannot claim the reserved row
do $$
declare c integer;
begin
 select count(*) into c from public.ohcc_v7_claim_report('queue-qa',(select stop from qa_ids where name='a'));
 if c<>0 then raise exception 'concurrent claim succeeded'; end if;
end $$;
\echo PASS concurrent worker cannot claim a reserved row

-- 3. a stale worker cannot finish the live reservation
do $$
declare ok boolean; r record;
begin
 ok:=public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='a'),'SENT','00000000-0000-4000-8000-000000000000');
 if ok then raise exception 'stale attempt completed the reservation'; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENDING' then raise exception 'stale finish changed state'; end if;
end $$;
\echo PASS stale attempt cannot finish the reservation

-- 4. finish without an attempt id is refused outright
do $$
declare refused boolean:=false;
begin
 begin
  perform public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='a'),'SENT',null);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'finish without attempt accepted'; end if;
end $$;
\echo PASS finish without attempt id is refused

-- 5. the owning worker finishes with its own attempt id
do $$
declare ok boolean; r record;
begin
 ok:=public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='a'),'SENT',(select attempt from qa_attempt where name='a1'));
 if not ok then raise exception 'owner finish failed'; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=(select stop from qa_ids where name='a');
 if r.delivery<>'SENT' or r.attempt_id is not null or r.claimed_at is not null then raise exception 'finish left residue: %',r; end if;
 if (select count(*) from public.ohcc_v7_stop_queue where stop_event_id=(select stop from qa_ids where name='a'))<>0 then raise exception 'finish left queue row'; end if;
end $$;
\echo PASS owning worker finishes with its attempt id

-- 6. a fresh reservation cannot be retried even with both attestations
do $$
declare n public.ohcc_notifications%rowtype; refused boolean:=false;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('b',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 insert into qa_attempt select 'b1', attempt_id from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',n.id::text,'RETRY',true,(select attempt from qa_attempt where name='b1'),true);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'fresh reservation was retried'; end if;
 if (select delivery from public.ohcc_v7_stop_reports where stop_event_id=n.id::text)<>'SENDING' then raise exception 'refused retry changed state'; end if;
end $$;
\echo PASS fresh SENDING refuses RETRY even with attestations

-- 7. a stale attempt id cannot release the reservation
do $$
declare refused boolean:=false;
begin
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='b'),'CONFIRM_SENT',false,'00000000-0000-4000-8000-000000000000',false);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'stale attempt released the row'; end if;
end $$;
\echo PASS stale attempt cannot release the reservation

-- 8. an invalid decision is refused
do $$
declare refused boolean:=false;
begin
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='b'),'RESEND',true,(select attempt from qa_attempt where name='b1'),true);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'invalid decision accepted'; end if;
end $$;
\echo PASS invalid decision refused

-- 9. retry after the lease still needs the absence attestation
do $$
declare refused boolean:=false;
begin
 update public.ohcc_v7_stop_reports set claimed_at=now()-interval '1 hour' where stop_event_id=(select stop from qa_ids where name='b');
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='b'),'RETRY',false,(select attempt from qa_attempt where name='b1'),true);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'retry without absence accepted'; end if;
end $$;
\echo PASS retry requires absence attestation

-- 10. retry after the lease still needs proof that the worker is dead
do $$
declare refused boolean:=false;
begin
 begin
  perform public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='b'),'RETRY',true,(select attempt from qa_attempt where name='b1'),false);
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'retry without dead worker accepted'; end if;
end $$;
\echo PASS retry requires proof that the worker is dead

-- 11. a proven-dead reservation returns to PENDING with backoff
do $$
declare j jsonb; r record; q record;
begin
 j:=public.ohcc_v7_reconcile_sending('queue-qa',(select stop from qa_ids where name='b'),'RETRY',true,(select attempt from qa_attempt where name='b1'),true);
 if (j->>'ok')::boolean is not true or (j->>'state')<>'PENDING' then raise exception 'retry not applied: %',j; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=(select stop from qa_ids where name='b');
 select * into q from public.ohcc_v7_stop_queue where stop_event_id=(select stop from qa_ids where name='b');
 if r.delivery<>'PENDING' or r.claimed_at is not null or r.attempt_id is not null then raise exception 'retry state wrong'; end if;
 if q.attempts<>1 or q.retry_after<=now() then raise exception 'retry backoff missing'; end if;
end $$;
\echo PASS proven-dead reservation returns PENDING with backoff

-- 12. two workers: the old attempt cannot close the new reservation
do $$
declare ok boolean; r record;
begin
 insert into qa_attempt select 'b2', attempt_id from public.ohcc_v7_claim_report('queue-qa',(select stop from qa_ids where name='b'));
 update public.ohcc_v7_stop_reports set claimed_at=now() where stop_event_id=(select stop from qa_ids where name='b');
 ok:=public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='b'),'SENT',(select attempt from qa_attempt where name='b1'));
 if ok then raise exception 'old worker closed the new reservation'; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=(select stop from qa_ids where name='b');
 if r.delivery<>'SENDING' or r.attempt_id<>(select attempt from qa_attempt where name='b2') then raise exception 'new reservation was damaged: %',r; end if;
 ok:=public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='b'),'SENT',(select attempt from qa_attempt where name='b2'));
 if not ok then raise exception 'new worker could not finish'; end if;
end $$;
\echo PASS old attempt cannot close a newer reservation

-- 13. owner confirm closes report, notice and queue
do $$
declare n public.ohcc_notifications%rowtype; j jsonb; r record; q integer;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('c',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 insert into qa_attempt select 'c1', attempt_id from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 j:=public.ohcc_v7_reconcile_sending('queue-qa',n.id::text,'CONFIRM_SENT',false,(select attempt from qa_attempt where name='c1'),false);
 if (j->>'state')<>'SENT' then raise exception 'confirm did not close: %',j; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=n.id::text;
 select count(*) into q from public.ohcc_v7_stop_queue where stop_event_id=n.id::text;
 if r.delivery<>'SENT' or (select delivery from public.ohcc_notifications where id=n.id)<>'SENT' or q<>0 then
  raise exception 'confirm left residue'; end if;
end $$;
\echo PASS owner confirm closes report notice and queue

-- 14. ABANDON closes an ambiguous reservation as UNCERTAIN, never as retryable
do $$
declare n public.ohcc_notifications%rowtype; j jsonb;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('d',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 insert into qa_attempt select 'd1', attempt_id from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 j:=public.ohcc_v7_reconcile_sending('queue-qa',n.id::text,'ABANDON',false,(select attempt from qa_attempt where name='d1'),false);
 if (j->>'state')<>'UNCERTAIN' then raise exception 'abandon state %',j; end if;
 if (select delivery from public.ohcc_v7_stop_reports where stop_event_id=n.id::text)<>'UNCERTAIN' then raise exception 'report not uncertain'; end if;
 if (select count(*) from public.ohcc_v7_stop_queue where stop_event_id=n.id::text)<>0 then raise exception 'queue row survived abandon'; end if;
 if exists(select 1 from public.ohcc_v7_pending_stops(20) where stop_event_id=n.id::text) then raise exception 'uncertain row pending again'; end if;
end $$;
\echo PASS abandon closes the reservation as UNCERTAIN

-- 15. a missing notice rolls the completion back: the row stays SENDING
do $$
declare n public.ohcc_notifications%rowtype; refused boolean:=false; r record;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('e',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('queue-qa',n.id::text,to_jsonb(n));
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 insert into qa_attempt select 'e1', attempt_id from public.ohcc_v7_claim_report('queue-qa',n.id::text);
 delete from public.ohcc_notifications where id=n.id;
 begin
  perform public.ohcc_v7_finish_report('queue-qa',n.id::text,'SENT',(select attempt from qa_attempt where name='e1'));
 exception when others then refused:=true;
 end;
 if not refused then raise exception 'finish without notice succeeded'; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=n.id::text;
 if r.delivery<>'SENDING' or r.attempt_id is null then raise exception 'failed finish was not rolled back: %',r; end if;
end $$;
\echo PASS missing notice rolls the completion back

-- 16. partial delivery is recorded as UNCERTAIN with the failure detail
do $$
declare ok boolean; r record;
begin
 insert into public.ohcc_notifications(id,task_id,repository,branch,execution,sandbox)
 values((select stop from qa_ids where name='e')::uuid,'queue-qa','o/r','dev','FINISHED','PAUSED');
 ok:=public.ohcc_v7_finish_report('queue-qa',(select stop from qa_ids where name='e'),'UNCERTAIN',(select attempt from qa_attempt where name='e1'),'часть 2/3 не подтверждена');
 if not ok then raise exception 'uncertain outcome not recorded'; end if;
 select * into r from public.ohcc_v7_stop_reports where stop_event_id=(select stop from qa_ids where name='e');
 if r.delivery<>'UNCERTAIN' or r.delivery_error is null then raise exception 'partial detail missing: %',r; end if;
 if exists(select 1 from public.ohcc_v7_pending_stops(20) where stop_event_id=(select stop from qa_ids where name='e')) then
  raise exception 'partial delivery became pending again'; end if;
end $$;
\echo PASS partial delivery becomes UNCERTAIN with detail and is never pending

-- 17. reconciling a missing report reports MISSING without side effects
do $$
declare j jsonb;
begin
 j:=public.ohcc_v7_reconcile_sending('queue-qa','00000000-0000-4000-8000-000000000001','CONFIRM_SENT',false,'00000000-0000-4000-8000-000000000002',false);
 if (j->>'ok')::boolean or (j->>'state')<>'MISSING' then raise exception 'missing report handled wrong: %',j; end if;
end $$;
\echo PASS reconciliation of a missing report is a no-op

-- 18. a stale SENDING row is never reclaimed by the pending query
do $$
declare n public.ohcc_notifications%rowtype;
begin
 insert into public.ohcc_notifications(task_id,repository,branch,execution,sandbox)
 values('queue-qa','o/r','dev','FINISHED','PAUSED') returning * into n;
 insert into qa_ids values('f',n.id::text);
 insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice,retry_after) values('queue-qa',n.id::text,to_jsonb(n),now()-interval '1 hour');
 insert into public.ohcc_v7_stop_reports(task_id,stop_event_id,report) values('queue-qa',n.id::text,'{"schema":"ohcc.report.v1"}');
 perform public.ohcc_v7_claim_report('queue-qa',n.id::text);
 update public.ohcc_v7_stop_reports set claimed_at=now()-interval '2 hours' where stop_event_id=n.id::text;
 if exists(select 1 from public.ohcc_v7_pending_stops(20) where stop_event_id=n.id::text) then raise exception 'stale SENDING was reclaimed'; end if;
end $$;
\echo PASS stale SENDING is never reclaimed automatically

-- 19. cleanup keeps the isolated database free of test rows
delete from public.ohcc_v7_stop_queue where task_id='queue-qa';
delete from public.ohcc_v7_stop_reports where task_id='queue-qa';
delete from public.ohcc_notifications where task_id='queue-qa';
\echo PASS queue reconciliation leaves no test rows
