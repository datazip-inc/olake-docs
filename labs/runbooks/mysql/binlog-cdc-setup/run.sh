#!/usr/bin/env bash
# Lab: what MySQL writes to its binary log, and the settings a change data capture (CDC) reader needs.
#
# MySQL steps (one source server; some steps add a replica or a second server):
#   ./run.sh defaults        a server with no binary log options: the defaults of the version
#   ./run.sh log-bin-off     binary logging off, on without a server ID, and on with the lab's option file
#   ./run.sh up              a fresh source with the lab's option file (mysql/cdc.cnf)
#   ./run.sh formats         STATEMENT, MIXED and ROW: what each writes for the same statements
#   ./run.sh error-1665      STATEMENT with READ COMMITTED, and who may change the format of a session
#   ./run.sh row-image       FULL, MINIMAL and NOBLOB: the columns an UPDATE and a DELETE write
#   ./run.sh row-metadata    MINIMAL and FULL: column names in the binary log (8.0 and later)
#   ./run.sh transactions    a SELECT, an open transaction, a ROLLBACK and a schema change
#   ./run.sh big-transaction a transaction larger than max_binlog_size, and rotation by size
#   ./run.sh compression     binlog_transaction_compression (8.0.20 and later)
#   ./run.sh checksum        binlog_checksum, and one changed byte in a closed file
#   ./run.sh pitr            point-in-time recovery: a backup, a mistaken DELETE, the replay around it
#   ./run.sh filters         binlog-ignore-db with STATEMENT and ROW, and a BLACKHOLE table
#   ./run.sh replication     a replica: its dump thread, FLUSH BINARY LOGS, and log_replica_updates
#   ./run.sh statements      statement, option and plugin names across 5.7, 8.0 and 8.4
#   ./run.sh all             every MySQL step in order, each captured under logs/mysql-<version>/
#
# Debezium steps (Kafka and Kafka Connect next to the source):
#   ./run.sh dbz-up          start Kafka and Kafka Connect
#   ./run.sh dbz-ok          the lab's settings: snapshot, then a change is streamed
#   ./run.sh dbz-session     one session writes in STATEMENT format while the connector streams
#   ./run.sh dbz-statement   binlog_format = STATEMENT when the connector starts
#   ./run.sh dbz-row-image   binlog_row_image = MINIMAL when the connector starts
#   ./run.sh dbz-noblob      binlog_row_image = NOBLOB: does the connector start, and what an UPDATE sends
#   ./run.sh dbz-compression binlog_transaction_compression = ON while the connector streams
#   ./run.sh dbz-log-bin-off the source restarted without binary logging
#   ./run.sh dbz-all         every Debezium step in order, captured under logs/debezium-<version>-mysql-<version>/
#
#   ./run.sh down            remove everything, volumes included
#
# Versions are chosen with environment variables, set for every step of a run:
#   MYSQL_VERSION=8.4.13 (default), 8.0.46 or 5.7.44. 5.7 runs as an x86-64 image.
#   DEBEZIUM_IMAGE=quay.io/debezium/connect:3.7.1.Final (default) or quay.io/debezium/connect:1.9.7.Final
set -euo pipefail
cd "$(dirname "$0")"

export MYSQL_VERSION="${MYSQL_VERSION:-8.4.13}"
case "$MYSQL_VERSION" in
  5.7.*) export MYSQL_PLATFORM="${MYSQL_PLATFORM:-linux/amd64}"; SERIES=5.7; EL=el7 ;;
  8.0.*) SERIES=8.0; EL=el9 ;;
  *)     SERIES=8.4; EL=el9 ;;
esac
export MYSQL_PLATFORM="${MYSQL_PLATFORM:-}"
if [[ "$MYSQL_PLATFORM" == linux/amd64 || "$(docker version --format '{{.Server.Arch}}' 2>/dev/null)" == amd64 ]]; then ARCH=x86_64; else ARCH=aarch64; fi
# The client package of the same version, which carries mysqlbinlog (see mysql/Dockerfile).
export CLIENT_RPM_URL="https://cdn.mysql.com/Downloads/MySQL-$SERIES/mysql-community-client-$MYSQL_VERSION-1.$EL.$ARCH.rpm"

export DEBEZIUM_IMAGE="${DEBEZIUM_IMAGE:-quay.io/debezium/connect:3.7.1.Final}"
DBZ_VERSION="${DEBEZIUM_IMAGE##*:}"; DBZ_VERSION="${DBZ_VERSION%.Final}"
case "$DBZ_VERSION" in 1.*) LEGACY=1 ;; *) LEGACY=0 ;; esac
CONNECT="http://localhost:${CONNECT_PORT:-18185}"
ALL_PROFILES=replication,filters,debezium

# ---- MySQL helpers -------------------------------------------------------------------------
# The statements go in on standard input: with -e the client stops at the first error even with --force.
# stdbuf keeps each error under its statement; the 5.7 client otherwise prints the error first.
sql() { # service, statements: each statement is printed above its answer; an error is printed and the step goes on
  printf '%s\n' "$2" | docker compose exec -T "$1" sh -c 'stdbuf -o0 -e0 mysql -uroot -prootpw -t -v -n --force 2>&1' | grep -v 'Using a password' || true
}
sql_as() { # user, password, service, statements
  printf '%s\n' "$4" | docker compose exec -T "$3" sh -c "stdbuf -o0 -e0 mysql -u$1 -p$2 -t -v -n --force 2>&1" | grep -v 'Using a password' || true
}
val() { docker compose exec -T "$1" mysql -uroot -prootpw -N -B -e "$2" 2>/dev/null; }
say() { printf '\n## %s\n' "$*"; }
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
show_cnf() { printf '  mysql/%s.cnf:\n' "$1"; sed 's/^/    /' "mysql/$1.cnf"; }

flavor() { # statement names by version: 8.0 added the source and replica forms, 8.4 removed the old ones
  VER="$(val source 'SELECT VERSION()')"
  case "$VER" in
    5.7.*)
      CHANGE="CHANGE MASTER TO"; HOSTOPTS="MASTER_HOST='source', MASTER_USER='repl', MASTER_PASSWORD='replpw'"
      START="START SLAVE"; STOP="STOP SLAVE"; STATUS="SHOW SLAVE STATUS"; BINSTATUS="SHOW MASTER STATUS"
      DUMP1="--master-data=1"; DUMP2="--master-data=2"; VERIFY=master_verify_checksum; UPDATES=log_slave_updates ;;
    8.0.*)
      CHANGE="CHANGE REPLICATION SOURCE TO"; HOSTOPTS="SOURCE_HOST='source', SOURCE_USER='repl', SOURCE_PASSWORD='replpw', GET_SOURCE_PUBLIC_KEY=1"
      START="START REPLICA"; STOP="STOP REPLICA"; STATUS="SHOW REPLICA STATUS"; BINSTATUS="SHOW MASTER STATUS"
      DUMP1="--source-data=1"; DUMP2="--source-data=2"; VERIFY=source_verify_checksum; UPDATES=log_replica_updates ;;
    *)
      CHANGE="CHANGE REPLICATION SOURCE TO"; HOSTOPTS="SOURCE_HOST='source', SOURCE_USER='repl', SOURCE_PASSWORD='replpw', GET_SOURCE_PUBLIC_KEY=1"
      START="START REPLICA"; STOP="STOP REPLICA"; STATUS="SHOW REPLICA STATUS"; BINSTATUS="SHOW BINARY LOG STATUS"
      DUMP1="--source-data=1"; DUMP2="--source-data=2"; VERIFY=source_verify_checksum; UPDATES=log_replica_updates ;;
  esac
}

VARS="'version','log_bin','log_bin_basename','server_id','binlog_format','binlog_row_image','binlog_row_metadata',
'binlog_row_value_options','binlog_rows_query_log_events','binlog_checksum','sync_binlog','max_binlog_size','binlog_cache_size',
'binlog_expire_logs_seconds','expire_logs_days','binlog_expire_logs_auto_purge','gtid_mode','enforce_gtid_consistency',
'log_replica_updates','log_slave_updates','binlog_transaction_compression','binlog_encryption',
'source_verify_checksum','master_verify_checksum'"
show_vars() { sql "$1" "SHOW GLOBAL VARIABLES WHERE Variable_name IN ($VARS);"; }

build() { docker compose build "$@" source 2>&1 | grep -E 'mysqlbinlog +Ver|client.rpm:|ERROR|error' | sed 's/^/  /' || true; }
up_source() { # option file name: (re)create the source with mysql/<name>.cnf and wait until it answers
  SOURCE_CNF="$1" docker compose up -d --wait --force-recreate source > /dev/null 2>&1
}
try_source() { # option file name: start the source with it and report whether the server came up
  local t0 s=""; t0="$(now)"
  SOURCE_CNF="$1" docker compose up -d --force-recreate source > /dev/null 2>&1 || true
  for _ in $(seq 1 120); do
    s="$(docker compose ps -a --format '{{.State}} {{.Health}}' source 2>/dev/null || true)"
    [[ "$s" == exited* || "$s" == "running healthy" ]] && break
    sleep 2
  done
  echo "  container: $s"
  docker compose logs --no-log-prefix --since "$t0" source 2>&1 | grep -E '\[ERROR\]|\[Warning\].*(bin|server.id|server_id)' | cut -c1-400 | sed 's/^/  /' || true
}

curfile() { val "$1" "$BINSTATUS" | awk 'NR == 1 {print $1}'; }
newfile() { val "$1" 'FLUSH BINARY LOGS' > /dev/null; curfile "$1"; }  # rotate, then name the file now written
position() { val "$1" "$BINSTATUS" | awk 'NR == 1 {print "  " $1 ", position " $2}'; }
fsize() { val "$1" 'SHOW BINARY LOGS' | awk -v f="$2" '$1 == f {print $2}'; }
events() { # service, file: SHOW BINLOG EVENTS for one file, one event a line, long Info cut short
  echo "  Pos      Event_type           End_pos  Info"
  docker compose exec -T "$1" mysql -uroot -prootpw -N -B -e "SHOW BINLOG EVENTS IN '$2'" 2>&1 | grep -v 'Using a password' |
    awk -F'\t' 'NF >= 6 { i = $6; if (length(i) > 150) i = substr(i, 1, 150) " [...]"; printf "  %-8s %-20s %-8s %s\n", $2, $3, $5, i; next } { print "  " $0 }' || true
}
event_counts() { val "$1" "SHOW BINLOG EVENTS IN '$2'" | awk -F'\t' '{ c[$3]++ } END { for (k in c) printf "  %s x %d\n", k, c[k] }' | sort; }
decode() { # service, file, [mysqlbinlog options]: what mysqlbinlog -v prints for the file, without its boilerplate
  docker compose exec -T "$1" sh -c "mysqlbinlog --base64-output=DECODE-ROWS -v ${3:-} /var/lib/mysql/$2" 2>&1 | awk '
    /^###/ { print "  " $0; next }
    /^# (Columns|Primary Key)|^#         / { print "  " $0; next }
    /^#[0-9][0-9][0-9][0-9][0-9][0-9] / { n = split($0, p, "\t"); if (n > 1 && p[2] ~ /^(Query|Table_map|Write_rows|Update_rows|Delete_rows|Xid|Transaction_[Pp]ayload|Rotate|Anonymous_GTID|GTID)/) print "  -- " p[2]; next }
    /^(BEGIN|COMMIT|INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|use )/ { print "  " $0; next }
    /^(ERROR|WARNING|mysqlbinlog)/ { print "  " $0; next }' || true
}
binlogs() { val "$1" 'SHOW BINARY LOGS' | tail -n "${2:-40}" | awk '{printf "  %-20s %10s\n", $1, $2}'; }

status() { # the replica status lines that matter here
  docker compose exec -T replica mysql -uroot -prootpw -e "$STATUS\G" 2>/dev/null |
    grep -E '^ *(Master_Log_File|Source_Log_File|Read_Master_Log_Pos|Read_Source_Log_Pos|Slave_IO_Running|Replica_IO_Running|Slave_SQL_Running|Replica_SQL_Running|Seconds_Behind_Master|Seconds_Behind_Source|Last_IO_Errno|Last_IO_Error|Last_SQL_Errno|Last_SQL_Error):' || true
}
settle() { # wait until the replica has applied everything the source has written
  local want got
  for _ in $(seq 1 30); do
    want="$(val source 'SELECT CONCAT(COUNT(*), "/", SUM(age)) FROM inventory.customers')"
    got="$(val replica 'SELECT CONCAT(COUNT(*), "/", SUM(age)) FROM inventory.customers' || true)"
    [[ "$want" == "$got" ]] && return 0
    sleep 1
  done
  return 0
}
provision() { # load the replica from a dump of the source that carries the file name and position
  sql replica "$STOP;"
  sql replica "$CHANGE $HOSTOPTS;"
  docker compose exec -T source mysqldump -uroot -prootpw --databases inventory --single-transaction "$DUMP1" 2>/dev/null |
    docker compose exec -T replica mysql -uroot -prootpw 2>&1 | grep -v 'Using a password' || true
  sql replica "$START;"
  settle
}

# ---- Kafka Connect helpers -------------------------------------------------------------------
kafka() { docker compose exec -T kafka /opt/kafka/bin/"$@" 2>/dev/null; }
wait_connect() { # until the REST API answers; the x86-64 image takes minutes on Apple silicon
  for _ in $(seq 1 240); do
    [[ "$(curl -s -o /dev/null -w '%{http_code}' "$CONNECT/connectors" || true)" == 200 ]] && return 0
    sleep 2
  done
  echo "  Kafka Connect did not answer on $CONNECT"; return 1
}
# Debezium 2.0 renamed database.server.name to topic.prefix and database.history.* to schema.history.internal.*.
dbz_config() { # topic prefix, database.server.id, extra key=value pairs
  python3 - "$LEGACY" "$@" <<'PY'
import json, sys
legacy, prefix, sid, *extra = sys.argv[1:]
c = {"connector.class": "io.debezium.connector.mysql.MySqlConnector", "tasks.max": "1",
     "database.hostname": "source", "database.port": "3306",
     "database.user": "debezium", "database.password": "dbz",
     "database.server.id": sid, "database.include.list": "inventory",
     "table.include.list": "inventory.customers"}
if legacy == "1":
    c.update({"database.server.name": prefix, "database.ssl.mode": "preferred",
              "database.history.kafka.bootstrap.servers": "kafka:9092",
              "database.history.kafka.topic": "schemahistory." + prefix})
else:
    c.update({"topic.prefix": prefix,
              "schema.history.internal.kafka.bootstrap.servers": "kafka:9092",
              "schema.history.internal.kafka.topic": "schemahistory." + prefix})
for kv in extra:
    k, v = kv.split("=", 1)
    c[k] = v
print(json.dumps(c))
PY
}
register() { # connector name, topic prefix, database.server.id, extra key=value pairs
  local name="$1" out code; shift
  out="$(mktemp)"
  code="$(curl -s -o "$out" -w '%{http_code}' -X PUT -H 'Content-Type: application/json' --data "$(dbz_config "$@")" "$CONNECT/connectors/$name/config" || true)"
  echo "  PUT /connectors/$name/config: $code"
  [[ "$code" == 20* ]] || cut -c1-600 "$out" | sed 's/^/  /'
  rm -f "$out"
}
state() {
  curl -s "$CONNECT/connectors/$1/status" |
    python3 -c 'import sys,json; d=json.load(sys.stdin); print(d["connector"]["state"] + "," + ",".join(t["state"] for t in d.get("tasks",[])))' 2>/dev/null || true
}
wait_for() { # connector name, pattern, seconds
  local s=""
  for _ in $(seq 1 "$3"); do
    s="$(state "$1")"
    if [[ "$s" =~ $2 ]]; then echo "  $1: $s"; return 0; fi
    sleep 1
  done
  echo "  $1: $s (gave up waiting for /$2/ after $3 s)"; return 0
}
cause() { # the exception lines of the failed task, without stack frames
  curl -s "$CONNECT/connectors/$1/status" |
    python3 -c 'import sys,json
for t in json.load(sys.stdin).get("tasks",[]):
    for l in t.get("trace","").splitlines():
        if not l.startswith("\tat ") and not l.startswith("\t..."): print("  "+(l if len(l)<=600 else l[:320]+" [...] "+l[-260:]))' 2>/dev/null || true
}
restart_task() { curl -s -o /dev/null -w "  POST /connectors/$1/tasks/0/restart: %{http_code}\n" -X POST "$CONNECT/connectors/$1/tasks/0/restart" || true; }
remove() { curl -s -o /dev/null -w "  DELETE /connectors/$1: %{http_code}\n" -X DELETE "$CONNECT/connectors/$1" || true; sleep 3; }
topic_count() { kafka kafka-get-offsets.sh --bootstrap-server kafka:9092 --topic "$1.inventory.customers" | awk -F: '{print $3}' || true; }
wait_count() { # topic prefix, count, seconds
  local c=""
  for _ in $(seq 1 "$3"); do
    c="$(topic_count "$1")"; [[ -n "$c" && "$c" -ge "$2" ]] && break
    sleep 1
  done
  echo "  events in $1.inventory.customers: ${c:-none}"
}
topic_ops() { # topic prefix: the operation and id of every event in the customers topic (r snapshot, c insert, u update, d delete)
  kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic "$1.inventory.customers" --from-beginning --timeout-ms 8000 |
    python3 -c 'import sys,json
out = []
for l in sys.stdin:
    l = l.strip()
    if not l or l == "null": continue
    try: p = json.loads(l).get("payload") or {}
    except ValueError: continue
    row = p.get("after") or p.get("before") or {}
    out.append("%s:%s" % (p.get("op"), row.get("id")))
print("  " + (" ".join(out) if out else "(no events)"))' || true
}
topic_last() { # topic prefix: the before and after of the last event in the customers topic
  kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic "$1.inventory.customers" --from-beginning --timeout-ms 8000 |
    python3 -c 'import sys,json
last = None
for l in sys.stdin:
    l = l.strip()
    if not l or l == "null": continue
    try: last = json.loads(l).get("payload") or last
    except ValueError: continue
if last: print("  op=%s\n  before=%s\n  after=%s" % (last.get("op"), json.dumps(last.get("before")), json.dumps(last.get("after"))))' || true
}
connect_log() { # timestamp, pattern: matching Kafka Connect log lines since then, long ones cut in the middle
  docker compose logs --no-log-prefix --since "$1" connect 2>&1 | grep -E "$2" | head -20 |
    awk '{ if (length($0) > 620) print "  " substr($0, 1, 330) " [...] " substr($0, length($0) - 259); else print "  " $0 }' || true
}
source_ids() { echo "  source rows: $(val source 'SELECT GROUP_CONCAT(id ORDER BY id) FROM inventory.customers')"; }

case "${1:-}" in
defaults)
  COMPOSE_PROFILES=$ALL_PROFILES docker compose down -v > /dev/null 2>&1 || true
  say "build the lab image for MySQL $MYSQL_VERSION ($CLIENT_RPM_URL)"
  build --no-cache
  say "no binary log options at all"
  show_cnf none
  up_source none
  flavor
  show_vars source
  say "variables that not every version has"
  for v in binlog_row_metadata binlog_transaction_compression binlog_expire_logs_seconds expire_logs_days; do
    sql source "SELECT @@GLOBAL.$v;"
  done
  sql source "SHOW BINARY LOGS; $BINSTATUS;"
  ;;
log-bin-off)
  flavor
  say "binary logging turned off"
  show_cnf no-binlog
  up_source no-binlog
  sql source "SELECT @@GLOBAL.log_bin, @@GLOBAL.server_id; SHOW BINARY LOGS; $BINSTATUS; SHOW BINLOG EVENTS LIMIT 2;"
  say "log_bin cannot be changed while the server runs"
  sql source "SET GLOBAL log_bin = ON;"
  [[ "$VER" == 5.7.* ]] || sql source "SET PERSIST log_bin = ON;"
  say "binary logging on without a server ID"
  show_cnf no-server-id
  try_source no-server-id
  [[ "$(docker compose ps --format '{{.State}}' source 2>/dev/null)" == running ]] && sql source "SELECT @@GLOBAL.log_bin, @@GLOBAL.server_id;"
  say "binary logging on with the lab's option file"
  show_cnf cdc
  up_source cdc
  sql source "SELECT @@GLOBAL.log_bin, @@GLOBAL.server_id, @@GLOBAL.log_bin_basename, @@GLOBAL.binlog_format, @@GLOBAL.binlog_row_image; SHOW BINARY LOGS;"
  ;;
up)
  COMPOSE_PROFILES=$ALL_PROFILES docker compose down -v > /dev/null 2>&1 || true
  build > /dev/null
  say "a fresh source with the lab's option file"
  show_cnf cdc
  up_source cdc
  flavor
  show_vars source
  say "what the server logged about the binary log at start"
  docker compose logs --no-log-prefix source 2>&1 | grep -iE 'binlog|binary log|log.bin|server.id' | grep -E '\[(Warning|ERROR|System)\]' | cut -c1-400 | sed 's/^/  /' || true
  ;;
formats)
  flavor
  for fmt in STATEMENT MIXED ROW; do
    say "binlog_format = $fmt, set for one session"
    F="$(newfile source)"
    sql source "SET SESSION binlog_format = '$fmt'; SHOW WARNINGS;
UPDATE inventory.customers SET age = 30 WHERE id = 5;
UPDATE inventory.customers SET notes = UUID() WHERE id = 1; SHOW WARNINGS;
UPDATE inventory.customers SET notes = USER() WHERE id = 2; SHOW WARNINGS;
DELETE FROM inventory.customers WHERE id = 999;
SELECT COUNT(*) FROM inventory.customers;"
    G="$(newfile source)"
    say "SHOW BINLOG EVENTS IN '$F'"
    events source "$F"
    say "mysqlbinlog -v $F"
    decode source "$F"
    say "one UPDATE of 1,000 rows of inventory.bulk, alone in $G"
    sql source "SET SESSION binlog_format = '$fmt'; UPDATE inventory.bulk SET n = n + 1;"
    newfile source > /dev/null
    event_counts source "$G"
    echo "  size of $G: $(fsize source "$G") bytes"
    val source "UPDATE inventory.customers SET age = 25 WHERE id = 5; UPDATE inventory.customers SET notes = 'first customer' WHERE id = 1; UPDATE inventory.customers SET notes = 'prefers email' WHERE id = 2;"
  done
  ;;
error-1665)
  flavor
  say "STATEMENT with READ COMMITTED"
  sql source "SET SESSION binlog_format = 'STATEMENT'; SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
INSERT INTO inventory.customers VALUES (6, 'Ana Costa', '3 Bay St', 38, NULL);"
  for fmt in MIXED ROW; do
    say "$fmt with READ COMMITTED"
    sql source "SET SESSION binlog_format = '$fmt'; SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
INSERT INTO inventory.customers VALUES (6, 'Ana Costa', '3 Bay St', 38, NULL); DELETE FROM inventory.customers WHERE id = 6;"
  done
  say "STATEMENT with REPEATABLE READ, the default isolation level"
  sql source "SET SESSION binlog_format = 'STATEMENT'; SELECT @@SESSION.transaction_isolation;
INSERT INTO inventory.customers VALUES (6, 'Ana Costa', '3 Bay St', 38, NULL); DELETE FROM inventory.customers WHERE id = 6;"
  say "an application user without admin privileges tries to change the format of its session"
  sql_as app apppw source "SET SESSION binlog_format = 'STATEMENT';"
  ;;
row-image)
  flavor
  for img in FULL MINIMAL NOBLOB; do
    say "binlog_row_image = $img: an UPDATE of one column and a DELETE"
    F="$(newfile source)"
    sql source "SET SESSION binlog_format = 'ROW'; SET SESSION binlog_row_image = '$img';
UPDATE inventory.customers SET age = age + 1 WHERE id = 2;
DELETE FROM inventory.customers WHERE id = 3;"
    newfile source > /dev/null
    decode source "$F"
    echo "  size of $F: $(fsize source "$F") bytes"
    val source "INSERT INTO inventory.customers VALUES (3, 'Li Wei', '77 Hill Ave', 33, 'gift wrap'); UPDATE inventory.customers SET age = 41 WHERE id = 2;"
  done
  ;;
row-metadata)
  flavor
  if [[ "$VER" == 5.7.* ]]; then sql source "SELECT @@GLOBAL.binlog_row_metadata;"; exit 0; fi
  for md in MINIMAL FULL; do
    say "binlog_row_metadata = $md"
    sql source "SET GLOBAL binlog_row_metadata = '$md'; SELECT @@GLOBAL.binlog_row_metadata;"
    F="$(newfile source)"
    val source "UPDATE inventory.customers SET age = age + 1 WHERE id = 4;"
    newfile source > /dev/null
    decode source "$F" "--print-table-metadata"
  done
  val source "SET GLOBAL binlog_row_metadata = 'MINIMAL'; UPDATE inventory.customers SET age = 29 WHERE id = 4;"
  ;;
transactions)
  flavor
  F="$(newfile source)"
  say "a SELECT: the position before and after"
  position source
  sql source "SELECT COUNT(*) FROM inventory.customers;"
  position source
  say "an open transaction: nothing is in $F until COMMIT"
  docker compose exec -T source mysql -uroot -prootpw -e "BEGIN; INSERT INTO inventory.customers VALUES (7, 'Kofi Mensah', '2 Ring Rd', 52, NULL); SELECT SLEEP(10); COMMIT;" > /dev/null 2>&1 &
  sleep 4
  sql source "SELECT trx_state, trx_rows_modified FROM information_schema.innodb_trx;"
  events source "$F"
  wait
  say "after COMMIT"
  events source "$F"
  say "a transaction that ends with ROLLBACK: the position before and after"
  position source
  sql source "BEGIN; DELETE FROM inventory.customers WHERE id = 7; ROLLBACK;"
  position source
  say "a schema change with binlog_format = ROW"
  sql source "SELECT @@GLOBAL.binlog_format; ALTER TABLE inventory.customers ADD COLUMN tier INT NULL; ALTER TABLE inventory.customers DROP COLUMN tier;"
  newfile source > /dev/null
  events source "$F"
  val source "DELETE FROM inventory.customers WHERE id = 7;"
  ;;
big-transaction)
  flavor
  say "max_binlog_size = 4096, then one transaction of three 1 MB rows"
  sql source "SET GLOBAL max_binlog_size = 4096; SELECT @@GLOBAL.max_binlog_size; SHOW GLOBAL STATUS LIKE 'Binlog_cache%';"
  F="$(newfile source)"
  val source "BEGIN; INSERT INTO inventory.filler (pad) VALUES (REPEAT('a', 1000000)); INSERT INTO inventory.filler (pad) VALUES (REPEAT('b', 1000000)); INSERT INTO inventory.filler (pad) VALUES (REPEAT('c', 1000000)); COMMIT;"
  sql source "SHOW GLOBAL STATUS LIKE 'Binlog_cache%';"
  say "the files from $F on"
  binlogs source 3
  say "events in $F"
  event_counts source "$F"
  say "then 20 small transactions"
  for i in $(seq 1 20); do val source "INSERT INTO inventory.filler (pad) VALUES (REPEAT('d', 400));"; done
  binlogs source 8
  sql source "SET GLOBAL max_binlog_size = 1073741824; SELECT @@GLOBAL.max_binlog_size;"
  val source "DELETE FROM inventory.filler;"
  ;;
compression)
  flavor
  if [[ "$VER" == 5.7.* ]]; then sql source "SELECT @@GLOBAL.binlog_transaction_compression;"; exit 0; fi
  for c in OFF ON; do
    say "binlog_transaction_compression = $c: one UPDATE of 1,000 rows"
    F="$(newfile source)"
    sql source "SET SESSION binlog_transaction_compression = $c; SELECT @@SESSION.binlog_transaction_compression, @@GLOBAL.binlog_transaction_compression_level_zstd AS zstd_level; UPDATE inventory.bulk SET n = n + 1;"
    newfile source > /dev/null
    event_counts source "$F"
    echo "  size of $F: $(fsize source "$F") bytes"
  done
  say "mysqlbinlog -v $F (first lines)"
  decode source "$F" | head -12
  sql source "SELECT LOG_TYPE, COMPRESSION_TYPE, TRANSACTION_COUNTER, COMPRESSED_BYTES_COUNTER, UNCOMPRESSED_BYTES_COUNTER FROM performance_schema.binary_log_transaction_compression_stats;"
  ;;
checksum)
  flavor
  sql source "SHOW GLOBAL VARIABLES WHERE Variable_name IN ('binlog_checksum', 'source_verify_checksum', 'master_verify_checksum', 'replica_sql_verify_checksum', 'slave_sql_verify_checksum');"
  F="$(newfile source)"
  val source "INSERT INTO noise.ticks (note) VALUES ('checksum test');"
  newfile source > /dev/null
  END="$(val source "SHOW BINLOG EVENTS IN '$F'" | awk -F'\t' '$3 == "Write_rows" {print $5; exit}')"
  OFF=$((END - 6))
  say "change one byte of the Write_rows event in $F (byte $OFF; the event ends at $END)"
  docker compose exec -T source sh -c "printf 'Z' | dd of=/var/lib/mysql/$F bs=1 seek=$OFF conv=notrunc 2> /dev/null"
  say "mysqlbinlog -v $F"
  decode source "$F" | grep -E '^  ###|ERROR|WARNING' || true
  say "mysqlbinlog --verify-binlog-checksum -v $F"
  decode source "$F" "--verify-binlog-checksum" | grep -E '^  ###|ERROR|WARNING|mysqlbinlog' || true
  say "SHOW BINLOG EVENTS with $VERIFY = OFF, then ON"
  sql source "SELECT @@GLOBAL.$VERIFY; SHOW BINLOG EVENTS IN '$F';" | grep -E 'Write_rows|ERROR|@@| [01] ' || true
  sql source "SET GLOBAL $VERIFY = ON; SHOW BINLOG EVENTS IN '$F';" | grep -E 'Write_rows|ERROR' || true
  sql source "SET GLOBAL $VERIFY = OFF;"
  say "remove the damaged file"
  sql source "PURGE BINARY LOGS TO '$(curfile source)'; SHOW BINARY LOGS;"
  ;;
pitr)
  flavor
  say "1. a backup of the shop database with its binary log position ($DUMP2, --flush-logs)"
  docker compose exec -T source sh -c "mysqldump -uroot -prootpw --single-transaction --flush-logs $DUMP2 --databases shop > /tmp/shop.sql" 2>&1 | grep -v 'Using a password' || true
  LINE="$(docker compose exec -T source grep -m1 -E 'CHANGE (MASTER|REPLICATION SOURCE) TO' /tmp/shop.sql)"
  echo "  $LINE"
  DFILE="$(echo "$LINE" | sed -E "s/.*_LOG_FILE='([^']+)'.*/\1/")"
  DPOS="$(echo "$LINE" | sed -E 's/.*_LOG_POS=([0-9]+).*/\1/')"
  say "2. after the backup: three new orders, the mistake, two more orders"
  sql source "INSERT INTO shop.orders (item, qty) VALUES ('glue', 6), ('tack', 7), ('file', 8);
DELETE FROM shop.orders WHERE qty > 0;
INSERT INTO shop.orders (item, qty) VALUES ('clamp', 9), ('ruler', 10);
SELECT * FROM shop.orders;"
  val source 'FLUSH BINARY LOGS' > /dev/null
  say "3. find the DELETE in $DFILE"
  events source "$DFILE"
  read -r STOP RESUME < <(val source "SHOW BINLOG EVENTS IN '$DFILE'" | awk -F'\t' '
    $3 ~ /Gtid/ { g = $2 } $3 == "Delete_rows" && !d { d = 1; stop = g } d && $3 == "Xid" && !r { r = $5 } END { print stop, r }')
  echo "  the DELETE transaction starts at $STOP and ends at $RESUME"
  say "4. what the binary log holds about the deleted rows"
  decode source "$DFILE" "--start-position=$STOP --stop-position=$RESUME"
  say "the time and the server ID of each event in that transaction, from the event headers"
  docker compose exec -T source mysqlbinlog --start-position="$STOP" --stop-position="$RESUME" "/var/lib/mysql/$DFILE" 2>&1 | grep -E '^#[0-9]{6} ' | cut -c1-140 | sed 's/^/  /' || true
  say "5. restore: drop the database, load the backup, replay from $DPOS to $STOP, then from $RESUME to the end of $DFILE"
  sql source "DROP DATABASE shop;"
  docker compose exec -T source sh -c "mysql -uroot -prootpw < /tmp/shop.sql" 2>&1 | grep -v 'Using a password' || true
  sql source "SELECT COUNT(*) AS rows_in_backup FROM shop.orders;"
  docker compose exec -T source sh -c "mysqlbinlog --start-position=$DPOS --stop-position=$STOP /var/lib/mysql/$DFILE | mysql -uroot -prootpw" 2>&1 | grep -v 'Using a password' || true
  docker compose exec -T source sh -c "mysqlbinlog --start-position=$RESUME /var/lib/mysql/$DFILE | mysql -uroot -prootpw" 2>&1 | grep -v 'Using a password' || true
  sql source "SELECT * FROM shop.orders;"
  say "6. there is no undo in the file itself: mysqlbinlog --flashback"
  docker compose exec -T source mysqlbinlog --flashback "/var/lib/mysql/$DFILE" 2>&1 | head -3 | sed 's/^/  /' || true
  ;;
filters)
  flavor
  say "a second server with a binary log filter"
  show_cnf filtered
  docker compose up -d --wait filtered > /dev/null 2>&1
  sql filtered "$BINSTATUS;"
  for fmt in STATEMENT ROW; do
    say "binlog_format = $fmt"
    F="$(newfile filtered)"
    sql filtered "SET SESSION binlog_format = '$fmt';
USE inventory; SELECT DATABASE(); INSERT INTO noise.ticks (note) VALUES ('$fmt, from inventory');
USE noise; SELECT DATABASE(); INSERT INTO inventory.customers VALUES (8, '$fmt, from noise', '1 Side St', 30, NULL);
USE inventory; SELECT DATABASE(); BEGIN; INSERT INTO inventory.customers VALUES (9, '$fmt, both', '1 Side St', 30, NULL); INSERT INTO noise.ticks (note) VALUES ('$fmt, both'); COMMIT;"
    newfile filtered > /dev/null
    say "mysqlbinlog -v $F"
    decode filtered "$F"
    val filtered "DELETE FROM inventory.customers WHERE id IN (8, 9); DELETE FROM noise.ticks;"
  done
  docker compose rm -sf filtered > /dev/null 2>&1 || true
  say "a BLACKHOLE table keeps no rows and still writes them to the binary log"
  F="$(newfile source)"
  sql source "CREATE TABLE inventory.relay (id INT NOT NULL PRIMARY KEY, note VARCHAR(32)) ENGINE = BLACKHOLE;
INSERT INTO inventory.relay VALUES (1, 'a'), (2, 'b');
SELECT COUNT(*) FROM inventory.relay;"
  newfile source > /dev/null
  decode source "$F"
  val source "DROP TABLE inventory.relay;"
  ;;
replication)
  flavor
  say "a replica, loaded from a dump"
  show_cnf replica
  docker compose up -d --wait --force-recreate replica > /dev/null 2>&1
  provision
  status
  say "the reader's connection on the source"
  sql source "SELECT USER, COMMAND, STATE FROM information_schema.PROCESSLIST WHERE COMMAND LIKE 'Binlog Dump%';"
  RF="$(newfile replica)"  # the replica's own binary log from here on holds only what it applies next
  say "two FLUSH BINARY LOGS on the source while the replica reads, then an insert"
  sql source "FLUSH BINARY LOGS; FLUSH BINARY LOGS; INSERT INTO inventory.customers VALUES (10, 'After Rotation', '1 Main St', 30, NULL);"
  settle
  status
  echo "  replica: $(val replica 'SELECT GROUP_CONCAT(id ORDER BY id) FROM inventory.customers')"
  say "does the replica write what it applied to its own binary log?"
  sql replica "SELECT @@GLOBAL.log_bin, @@GLOBAL.$UPDATES;"
  say "mysqlbinlog -v $RF on the replica"
  decode replica "$RF"
  if [[ "$VER" == 5.7.* ]]; then
    say "the replica restarted with log-slave-updates"
    show_cnf replica-updates
    REPLICA_CNF=replica-updates docker compose up -d --wait --force-recreate replica > /dev/null 2>&1
    sql replica "SELECT @@GLOBAL.$UPDATES;"
    RF="$(newfile replica)"
    sql source "INSERT INTO inventory.customers VALUES (11, 'After Restart', '1 Main St', 30, NULL);"
    settle
    status
    say "mysqlbinlog -v $RF on the replica"
    decode replica "$RF"
  fi
  val source "DELETE FROM inventory.customers WHERE id IN (10, 11);"
  docker compose rm -sf replica > /dev/null 2>&1 || true
  ;;
statements)
  flavor
  for stmt in "SHOW MASTER STATUS" "SHOW BINARY LOG STATUS" "SHOW MASTER LOGS" "SHOW BINARY LOGS"; do
    say "$stmt"
    sql source "$stmt;" | head -8
  done
  for opt in --master-data=2 --source-data=2; do
    say "mysqldump $opt (the first lines of output that are not data)"
    docker compose exec -T source sh -c "mysqldump -uroot -prootpw $opt --single-transaction --databases shop" 2>&1 | grep -v 'Using a password' | grep -iE 'CHANGE|mysqldump|warning|unknown' | head -3 | sed 's/^/  /' || true
  done
  say "SET GLOBAL binlog_format"
  sql source "SET GLOBAL binlog_format = 'ROW'; SHOW WARNINGS;"
  say "authentication plugins"
  sql source "SELECT PLUGIN_NAME, PLUGIN_STATUS FROM information_schema.PLUGINS WHERE PLUGIN_NAME IN ('mysql_native_password', 'caching_sha2_password', 'sha256_password');
SELECT user, plugin FROM mysql.user WHERE user IN ('debezium', 'repl', 'app');
CREATE USER 'oldclient'@'%' IDENTIFIED WITH mysql_native_password BY 'oldpw'; SHOW WARNINGS;
DROP USER IF EXISTS 'oldclient'@'%';"
  ;;
all)
  log="logs/mysql-$MYSQL_VERSION"
  mkdir -p "$log"
  rm -f "$log"/*.txt
  n=0
  for step in defaults log-bin-off up formats error-1665 row-image row-metadata transactions big-transaction compression checksum pitr filters replication statements; do
    n=$((n + 1))
    file="$log/$(printf '%02d' "$n")-$step.txt"
    echo "== $step -> $file"
    { echo "# ./run.sh $step    MySQL $MYSQL_VERSION    $(now)"; "$0" "$step"; } > "$file" 2>&1 < /dev/null || echo "   (step exited with an error, see the file)"
  done
  "$0" down
  ;;

dbz-up)
  say "Kafka and Kafka Connect with $DEBEZIUM_IMAGE"
  docker compose up -d --wait kafka > /dev/null 2>&1
  docker compose up -d connect > /dev/null 2>&1
  wait_connect
  curl -s "$CONNECT/" | sed 's/^/  /'; echo
  curl -s "$CONNECT/connector-plugins" | python3 -c 'import sys,json
for p in json.load(sys.stdin):
    if "MySql" in p["class"]: print("  " + p["class"] + " " + p.get("version", ""))' || true
  ;;
dbz-ok)
  flavor
  say "a connector on the lab's settings"
  sql source "SELECT @@GLOBAL.log_bin, @@GLOBAL.binlog_format, @@GLOBAL.binlog_row_image;"
  T0="$(now)"
  register c-ok ok 5401
  wait_for c-ok 'RUNNING,RUNNING|FAILED' 180
  wait_count ok 5 90
  sql source "INSERT INTO inventory.customers VALUES (20, 'Streamed Row', '4 Elm St', 40, NULL);"
  wait_count ok 6 60
  topic_ops ok
  if [[ "$(state c-ok)" != RUNNING,RUNNING ]]; then cause c-ok; connect_log "$T0" 'ERROR'; fi
  ;;
dbz-session)
  flavor
  say "one session writes in STATEMENT format while c-ok streams, then another row in ROW format"
  T0="$(now)"
  sql source "SET SESSION binlog_format = 'STATEMENT'; INSERT INTO inventory.customers VALUES (21, 'Statement Row', '5 Elm St', 41, NULL);"
  wait_for c-ok 'FAILED' 30
  sql source "INSERT INTO inventory.customers VALUES (22, 'Row After', '6 Elm St', 42, NULL);"
  sleep 10
  echo "  c-ok: $(state c-ok)"
  cause c-ok
  topic_ops ok
  source_ids
  say "the Kafka Connect log since the STATEMENT insert"
  connect_log "$T0" 'Received DML|statement or mixed|ERROR'
  if [[ "$(state c-ok)" == *FAILED* ]]; then
    say "event.processing.failure.handling.mode = warn"
    register c-ok ok 5401 event.processing.failure.handling.mode=warn
    sleep 3
    restart_task c-ok
    wait_for c-ok 'RUNNING,RUNNING' 90
    sleep 10
    topic_ops ok
  fi
  remove c-ok
  val source "DELETE FROM inventory.customers WHERE id >= 20;"
  ;;
dbz-noblob)
  flavor
  say "SET GLOBAL binlog_row_image = 'NOBLOB', then a new connector and an UPDATE that leaves the TEXT column alone"
  sql source "SET GLOBAL binlog_row_image = 'NOBLOB'; SELECT @@GLOBAL.binlog_row_image;"
  register c-noblob noblob 5406
  wait_for c-noblob 'FAILED|RUNNING,RUNNING' 120
  sleep 5
  echo "  c-noblob: $(state c-noblob)"
  if [[ "$(state c-noblob)" == RUNNING,RUNNING ]]; then
    wait_count noblob 5 90
    sql source "UPDATE inventory.customers SET age = age + 1 WHERE id = 1; SELECT id, age, notes FROM inventory.customers WHERE id = 1;"
    wait_count noblob 6 60
    topic_last noblob
  else
    cause c-noblob
  fi
  remove c-noblob
  sql source "SET GLOBAL binlog_row_image = 'FULL';"
  val source "UPDATE inventory.customers SET age = 25 WHERE id = 1;"
  ;;
dbz-statement|dbz-row-image)
  flavor
  if [[ "$1" == dbz-statement ]]; then SETTING="binlog_format = 'STATEMENT'"; RESET="binlog_format = 'ROW'"; NAME=c-stmt; PFX=stmt; SID=5402
  else SETTING="binlog_row_image = 'MINIMAL'"; RESET="binlog_row_image = 'FULL'"; NAME=c-minimal; PFX=minimal; SID=5403; fi
  say "SET GLOBAL $SETTING, then a new connector"
  sql source "SET GLOBAL $SETTING; SELECT @@GLOBAL.binlog_format, @@GLOBAL.binlog_row_image;"
  register "$NAME" "$PFX" "$SID"
  wait_for "$NAME" 'FAILED|RUNNING,RUNNING' 120
  sleep 5
  echo "  $NAME: $(state "$NAME")"
  cause "$NAME"
  remove "$NAME"
  sql source "SET GLOBAL $RESET;"
  ;;
dbz-compression)
  flavor
  if [[ "$VER" == 5.7.* ]]; then echo "  binlog_transaction_compression does not exist on $VER"; exit 0; fi
  say "SET GLOBAL binlog_transaction_compression = ON, then a new connector and two inserts"
  sql source "SET GLOBAL binlog_transaction_compression = ON;"
  T0="$(now)"
  register c-zstd zstd 5404
  wait_for c-zstd 'RUNNING,RUNNING|FAILED' 120
  wait_count zstd 5 90
  F="$(curfile source)"
  sql source "INSERT INTO inventory.customers VALUES (23, 'Compressed One', '7 Elm St', 43, NULL); INSERT INTO inventory.customers VALUES (24, 'Compressed Two', '8 Elm St', 44, NULL);"
  wait_count zstd 7 60
  event_counts source "$F"
  topic_ops zstd
  echo "  c-zstd: $(state c-zstd)"
  [[ "$(state c-zstd)" == RUNNING,RUNNING ]] || { cause c-zstd; connect_log "$T0" 'ERROR'; }
  remove c-zstd
  sql source "SET GLOBAL binlog_transaction_compression = OFF;"
  val source "DELETE FROM inventory.customers WHERE id >= 20;"
  ;;
dbz-log-bin-off)
  flavor
  say "the source restarted with skip-log-bin, then a new connector"
  show_cnf no-binlog
  up_source no-binlog
  sql source "SELECT @@GLOBAL.log_bin;"
  register c-nolog nolog 5405
  wait_for c-nolog 'FAILED|RUNNING,RUNNING' 120
  sleep 5
  echo "  c-nolog: $(state c-nolog)"
  cause c-nolog
  remove c-nolog
  up_source cdc
  ;;
dbz-all)
  log="logs/debezium-$DBZ_VERSION-mysql-$MYSQL_VERSION"
  mkdir -p "$log"
  rm -f "$log"/*.txt
  "$0" up > /dev/null 2>&1
  n=0
  for step in dbz-up dbz-ok dbz-session dbz-statement dbz-row-image dbz-noblob dbz-compression dbz-log-bin-off; do
    n=$((n + 1))
    file="$log/$(printf '%02d' "$n")-$step.txt"
    echo "== $step -> $file"
    { echo "# ./run.sh $step    Debezium $DBZ_VERSION, MySQL $MYSQL_VERSION    $(now)"; "$0" "$step"; } > "$file" 2>&1 < /dev/null || echo "   (step exited with an error, see the file)"
    # Debezium before 3.0 reads MySQL 8.4 with SHOW MASTER STATUS: the first connector shows it, the rest add nothing.
    [[ "$step" == dbz-ok && "$LEGACY" == 1 && "$MYSQL_VERSION" == 8.4.* ]] && break
  done
  docker compose logs --no-log-prefix connect 2>&1 | grep -E 'Kafka version|Debezium version|MySqlConnectorTask|binlog|SHOW MASTER|ERROR|WARN' | cut -c1-500 > "$log/connect-log-excerpt.txt" || true
  "$0" down
  ;;
down)
  COMPOSE_PROFILES=$ALL_PROFILES docker compose down -v --remove-orphans > /dev/null 2>&1 || true
  ;;
*)
  sed -n '2,37p' "$0"; exit 1
  ;;
esac
