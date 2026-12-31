#!/usr/bin/env bash
# Idempotent restore of the local QA environment. A sandbox reset removes the apt packages and
# sometimes the cluster, while /workspace/.ohcc-env usually survives.
set -uo pipefail

PREFIX="${OHCC_ENV_PREFIX:-/workspace/.ohcc-env}"
PGPORT="${OHCC_PG_PORT:-55432}"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"

if [[ -z "$PGBIN" || ! -x "$PGBIN/psql" ]]; then
  echo "[restore] PostgreSQL is missing, installing"
  sudo apt-get update >/tmp/ohcc-apt-update.log 2>&1 || { echo "[restore] apt update failed"; exit 1; }
  sudo apt-get install -y postgresql >/tmp/ohcc-apt-install.log 2>&1 || { echo "[restore] apt install failed"; exit 1; }
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
fi
echo "[restore] postgres $("$PGBIN/psql" --version | awk '{print $3}') at $PGBIN"

if ! "$PGBIN/pg_isready" -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1; then
  if [[ ! -d "$PREFIX/pgdata" ]]; then
    echo "[restore] no cluster in $PREFIX/pgdata, refusing to invent one"
    exit 1
  fi
  "$PGBIN/pg_ctl" -D "$PREFIX/pgdata" -o "-p $PGPORT -k /tmp" -l "$PREFIX/logs/pg-restore.log" start \
    || { echo "[restore] pg_ctl start failed"; exit 1; }
  for _ in $(seq 1 20); do
    "$PGBIN/pg_isready" -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1 && break
    sleep 1
  done
fi
"$PGBIN/pg_isready" -h 127.0.0.1 -p "$PGPORT" || exit 1

for db in ohcc_int ohcc_rollback ohcc_kinds ohcc_ctrl; do
  "$PGBIN/psql" -h 127.0.0.1 -p "$PGPORT" -U openhands -d postgres -tAc "create database $db" >/dev/null 2>&1
done
echo "[restore] databases: $("$PGBIN/psql" -h 127.0.0.1 -p "$PGPORT" -U openhands -d postgres -tAc \
  "select string_agg(datname, ', ' order by datname) from pg_database where datname like 'ohcc%'")"

for tool in "$PREFIX/bin/deno" "$PREFIX/bin/postgrest"; do
  [[ -x "$tool" ]] || { echo "[restore] missing $tool, run bootstrap.sh"; exit 1; }
done
[[ -d "$PREFIX/nodeqa/node_modules/playwright" ]] || { echo "[restore] playwright sources missing"; exit 1; }
[[ -d "$PREFIX/browsers" ]] || { echo "[restore] playwright browsers missing"; exit 1; }
echo "[restore] deno $("$PREFIX/bin/deno" --version | head -1), postgrest $("$PREFIX/bin/postgrest" --version)"
echo "[restore] OK"
