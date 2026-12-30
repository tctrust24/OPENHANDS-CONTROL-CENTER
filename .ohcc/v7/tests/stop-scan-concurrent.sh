#!/usr/bin/env bash
# Disposable PostgreSQL only: real backends compete for one scan revision.
# Every worker locks the queue row, then calls the atomic RPC with expected revision 0.
# Exactly one worker may commit; the others must be rejected with no data change.
set -uo pipefail

DB="${OHCC_CONC_DB:-ohcc_int}"
N="${OHCC_CONC_WORKERS:-8}"
TASK="conc-$RANDOM$RANDOM"
TMP=$(mktemp -d /tmp/ohcc-conc.XXXXXX)
cleanup() {
  psql -q -d "$DB" -c "delete from public.ohcc_v7_stop_reports where task_id='$TASK'; delete from public.ohcc_v7_events where task_id='$TASK'; delete from public.ohcc_v7_event_cursors where task_id='$TASK'; delete from public.ohcc_v7_stop_queue where task_id='$TASK';" >/dev/null 2>&1
  rm -rf "$TMP"
}
trap cleanup EXIT

psql -v ON_ERROR_STOP=1 -q -d "$DB" -c "insert into public.ohcc_v7_stop_queue(task_id,stop_event_id,notice) values('$TASK','stop-a','{}');" || {
  echo "FAIL fixture insert"; exit 1; }

for i in $(seq 1 "$N"); do
  (
    psql -v ON_ERROR_STOP=1 -q -d "$DB" >>"$TMP/$i.out" 2>"$TMP/$i.err" <<SQL
begin;
select 1 from public.ohcc_v7_stop_queue where task_id='$TASK' and stop_event_id='stop-a' for update;
select public.ohcc_v7_persist_stop_scan(
  '$TASK','stop-a',
  '[{"taskId":"$TASK","id":"e-$i","at":"2026-01-01T00:00:0$i","text":"worker $i"}]'::jsonb,
  null,'c1',0,
  '{"schema":"ohcc.stop-scan.v1","taskId":"$TASK","stopId":"stop-a","next":"c1","done":false}'::jsonb);
commit;
SQL
    echo $? >"$TMP/$i.rc"
  ) &
done
wait

wins=0; losses=0
for i in $(seq 1 "$N"); do
  if [ "$(cat "$TMP/$i.rc" 2>/dev/null)" = 0 ]; then wins=$((wins+1)); else losses=$((losses+1)); fi
done

state=$(psql -At -d "$DB" -c "select (select scan_revision from public.ohcc_v7_stop_queue where task_id='$TASK' and stop_event_id='stop-a')||'|'||(select count(*) from public.ohcc_v7_events where task_id='$TASK')||'|'||coalesce((select checkpoint from public.ohcc_v7_event_cursors where task_id='$TASK'),'-')")
revision=${state%%|*}; rest=${state#*|}; events=${rest%%|*}; checkpoint=${rest#*|}

fail=0
if [ "$wins" != 1 ]; then echo "FAIL exactly one worker commits want=1 got=$wins"; fail=1; else echo "PASS exactly one of $N concurrent workers commits"; fi
if [ "$losses" != "$((N-1))" ]; then echo "FAIL rejected workers want=$((N-1)) got=$losses"; fail=1; else echo "PASS every losing worker is rejected"; fi
if [ "$revision" != 1 ]; then echo "FAIL scan revision want=1 got=$revision"; fail=1; else echo "PASS scan revision advanced exactly once"; fi
if [ "$events" != 1 ]; then echo "FAIL stored events want=1 got=$events"; fail=1; else echo "PASS only the winning page is stored"; fi
if [ "$checkpoint" != c1 ]; then echo "FAIL checkpoint want=c1 got=$checkpoint"; fail=1; else echo "PASS checkpoint committed once"; fi
loser_fences=$(grep -l "scan revision conflict" "$TMP"/*.err 2>/dev/null | wc -l)
if [ "$loser_fences" != "$((N-1))" ]; then
  echo "FAIL every loser must fail on the revision fence want=$((N-1)) got=$loser_fences"
  grep -h "ERROR" "$TMP"/*.err 2>/dev/null | sed 's/^/     /' | head -5; fail=1
else
  echo "PASS every loser fails on the revision fence (scan revision conflict)"
  grep -h "ERROR" "$TMP"/*.err 2>/dev/null | sed 's/^/     /' | head -1
fi
exit "$fail"
