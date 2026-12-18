#!/usr/bin/env bash
# Lab: a Kafka Connect S3 sink that writes no files, or too many small ones. Every step counts the
# objects the sink wrote to the bucket and the records in each one.
#
#   ./run.sh fetch        download the S3 sink connector archive from Confluent Hub into ./work
#   ./run.sh up           start Kafka, MinIO and Kafka Connect with the S3 sink plug-in; create the bucket
#   ./run.sh no-flush     100 records and flush.size=1000: no file; then 900 more records
#   ./run.sh ignored      rotate.interval.ms with the default partitioner
#   ./run.sh record-time  rotate.interval.ms on record time: a burst, nothing for 60 s, then one record
#   ./run.sh schedule     rotate.schedule.interval.ms without timezone, then with it
#   ./run.sh small-flush  flush.size=3, the value in the example configuration the archive ships; then 500 with a schedule
#   ./run.sh partitions   the same trickle into a 1-partition and a 6-partition topic; a longer schedule on the second
#   ./run.sh interleaved  TimeBasedPartitioner and records whose timestamps alternate between two hours
#   ./run.sh tombstone    a record with a null value: errors.tolerance, behavior.on.null.values, and a path with "tombstone" in it
#   ./run.sh credentials  no AWS credentials in the connector or in the worker
#   ./run.sh bucket       a bucket that does not exist
#   ./run.sh parquet      ParquetFormat on records without a schema, then with one
#   ./run.sh all          every step from up to parquet in order, each captured under logs/kafka-connect-<version>/
#   ./run.sh down         remove the containers (./work stays; delete it by hand)
#
# Old Kafka Connect (amd64 image, slow on Apple silicon):
#   CONNECT_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh all
set -euo pipefail
cd "$(dirname "$0")"

export CONNECT_IMAGE="${CONNECT_IMAGE:-quay.io/debezium/connect:3.7.1.Final}"
CONNECT="http://localhost:${CONNECT_PORT:-18320}"
S3_VERSION="${S3_VERSION:-12.1.16}"
HUB=https://hub-downloads.confluent.io/api/plugins/confluentinc/kafka-connect-s3/versions
HUB_API=https://api.hub.confluent.io/api/plugins/confluentinc/kafka-connect-s3/versions
PLUGIN=work/plugins/confluentinc-kafka-connect-s3
S3_CLASS=io.confluent.connect.s3.S3SinkConnector
BUCKET=lab-bucket
RUNNING='RUNNING tasks=\[RUNNING\]'
MARK=0

legacy() { [[ "$CONNECT_IMAGE" == *:1.* ]]; }
# Seconds to let a connector settle. The 1.9 image is built for x86 and runs under emulation on Apple silicon.
SETTLE="${SETTLE:-$(legacy && echo 20 || echo 8)}"

dc() { docker compose "$@"; }
kafka() { dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/"$@" 2>/dev/null; }
say() { printf '\n## %s\n' "$*"; }

connect_log() { dc logs --no-color --no-log-prefix connect 2>/dev/null; }
mark() { MARK=$(connect_log | wc -l | tr -d ' '); }
since_mark() { connect_log | tail -n +"$((MARK + 1))"; }
# logged PATTERN [N]: the worker log lines since the last mark that match, without the timestamp.
logged() {
  echo "--- worker log since the last mark"
  since_mark | grep -E "$1" | grep -vE '^[[:space:]]+at |^[[:space:]]+\.\.\. ' |
    sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9:,.]+ +//' | cut -c1-600 | head -n "${2:-12}" || true
  echo "---"
}
countlog() { since_mark | grep -cE "$1" || true; }
wait_log() { # pattern, seconds: wait for a log line written after the last mark
  for _ in $(seq 1 "$2"); do
    if [[ "$(countlog "$1")" -gt 0 ]]; then return 0; fi
    sleep 1
  done
  echo "  (no log line matched /$1/ in $2 s)"
}

state() {
  curl -s "$CONNECT/connectors/$1/status" |
    python3 -I -c 'import sys,json; d=json.load(sys.stdin); print("connector=%s tasks=[%s]" % (d["connector"]["state"], ",".join(t["state"] for t in d.get("tasks",[]))))' 2>/dev/null || echo "(no status)"
}
wait_for() { # connector name, pattern, seconds
  local s=""
  for _ in $(seq 1 "$3"); do
    s="$(state "$1")"
    if [[ "$s" =~ $2 ]]; then echo "  $1: $s"; return 0; fi
    sleep 1
  done
  echo "  $1: $s (gave up waiting for /$2/)"
}
cause() { # connector name: the exception lines of a failed connector or task, without stack frames
  curl -s "$CONNECT/connectors/$1/status" |
    python3 -I -c 'import sys,json
d = json.load(sys.stdin)
for where, t in [("connector", d.get("connector", {}))] + [("task %s" % t.get("id"), t) for t in d.get("tasks", [])]:
    lines = [l for l in t.get("trace", "").splitlines() if not l.startswith("\tat ") and not l.startswith("\t...")]
    if lines: print("  %s trace:" % where)
    for l in lines: print("    " + l[:1500])'
}
rest() { curl -s -o /dev/null -w "  $1 $2: HTTP %{http_code}\n" -X "$1" "$CONNECT$2"; }
put() { # connector name, configuration as JSON: create or replace the connector
  local out code
  out="$(curl -s -w '\n%{http_code}' -X PUT -H 'Content-Type: application/json' --data "$2" "$CONNECT/connectors/$1/config")"
  code="${out##*$'\n'}"
  echo "  PUT /connectors/$1/config: HTTP $code"
  if [[ "$code" != 2* ]]; then
    echo "${out%$'\n'*}" | python3 -I -c 'import sys,json
d = json.load(sys.stdin)
print("  " + str(d.get("message", ""))[:900])
for c in d.get("configs", []):
    for e in c.get("value", {}).get("errors", []): print("  %s: %s" % (c["value"]["name"], e))' 2>/dev/null || echo "${out%$'\n'*}" | cut -c1-900
  fi
}
# apply NAME CONFIG: replace the configuration; if the task is FAILED afterwards, restart it once.
apply() {
  put "$1" "$2"
  sleep $((SETTLE + 10))
  echo "  $((SETTLE + 10)) s after the change: $(state "$1")"
  if [[ "$(state "$1")" == *FAILED* ]]; then
    rest POST "/connectors/$1/tasks/0/restart"
    sleep $((SETTLE + 10))
    echo "  after the restart call: $(state "$1")"
  fi
}
remove() { rest DELETE "/connectors/$1"; sleep 3; }

# Topics and records. The tools are those of the Kafka 4.3.1 broker image in both runs.
topic() { kafka kafka-topics.sh --bootstrap-server kafka:9092 --create --topic "$1" --partitions "$2" --replication-factor 1 | sed 's/^/  /'; }
produce() { # topic: one record per line of stdin, no key
  dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 --topic "$1" > /dev/null 2>&1
}
produce_keyed() { # topic: lines of key:value; the value NULL is sent as a null value (a tombstone)
  dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 --topic "$1" \
    --property parse.key=true --property key.separator=: --property null.marker=NULL > /dev/null 2>&1
}
records() { # first id, last id: one JSON record per line
  python3 -I -c 'import sys
for i in range(int(sys.argv[1]), int(sys.argv[2]) + 1): print("{\"id\":%d,\"item\":\"item-%d\",\"qty\":%d}" % (i, i, i % 5 + 1))' "$1" "$2"
}
count() { # topic: its end offset, which is the number of records written to it
  local out; out="$(kafka kafka-get-offsets.sh --bootstrap-server kafka:9092 --topic "^$1\$" || true)"
  echo "  end offsets: ${out:-$1: no such topic}" | tr '\n' ' '; echo
}
group() { # connector name: the consumer group of a sink connector is connect-<name>
  echo "  consumer group connect-$1:"
  kafka kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group "connect-$1" |
    grep -vE '^\s*$' | awk '{print "    " $1, $2, $3, $4, $5, $6}' || true
}

# What is in the bucket. mc runs inside the MinIO container.
mc() { dc exec -T minio sh -c 'mc alias set lab http://localhost:9000 admin password > /dev/null 2>&1; mc "$@"' mc "$@"; }
objects() { mc ls --recursive "lab/$BUCKET/$1/" 2>/dev/null | grep -c . || true; }
# files PREFIX: how many objects the sink wrote under lab-bucket/PREFIX/, and the records in each
# (one JSON record per line; a Parquet object is counted in bytes only).
files() {
  dc exec -T minio sh -c '
    mc alias set lab http://localhost:9000 admin password > /dev/null 2>&1
    rm -rf /tmp/dl && mkdir -p /tmp/dl
    mc cp --recursive --quiet "lab/$1/$2/" /tmp/dl/ > /dev/null 2>&1 || true' sh "$BUCKET" "$1"
  # The MinIO image has no find, so the copies come out as a tar stream and are counted here.
  docker cp "$(dc ps -q minio)":/tmp/dl - 2>/dev/null |
    python3 -I -c 'import sys, tarfile, collections
bucket, prefix = sys.argv[1], sys.argv[2]
rows = []
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|*") as t:
    for m in t:
        if m.isfile():
            data = t.extractfile(m).read()
            rows.append((data.count(b"\n"), m.size, m.name.split("/", 1)[1]))
rows.sort(key=lambda r: r[2])
print("  objects under %s/%s/: %d" % (bucket, prefix, len(rows)))
if not rows: sys.exit(0)
js = [r[0] for r in rows if r[2].endswith(".json")]
if js:
    print("  records in them: %d; per object: min %d, max %d, average %.1f" % (sum(js), min(js), max(js), sum(js) / len(js)))
b = [r[1] for r in rows]
print("  bytes per object: min %d, max %d" % (min(b), max(b)))
folders = collections.Counter(r[2].rsplit("/", 1)[0] for r in rows)
for i, (f, c) in enumerate(sorted(folders.items())):
    if i == 8: print("    ... %d more folders" % (len(folders) - 8)); break
    print("    %s/%s/: %d objects" % (prefix, f, c))
for r in rows[:3] + (rows[-1:] if len(rows) > 3 else []):
    print("    %s/%s  (%s%d bytes)" % (prefix, r[2], ("%d records, " % r[0]) if r[2].endswith(".json") else "", r[1]))' "$BUCKET" "$1"
}
wait_objects() { # prefix, at least this many objects, seconds
  for _ in $(seq 1 "$3"); do
    if [[ "$(objects "$1")" -ge "$2" ]]; then return 0; fi
    sleep 1
  done
  echo "  (fewer than $2 objects under $1/ after $3 s)"
}
wait_stable() { # prefix, seconds: wait until the number of objects has stopped growing for 10 s
  local last=-1 n same=0
  for _ in $(seq 1 $(( $2 / 5 ))); do
    n="$(objects "$1")"
    if [[ "$n" -gt 0 && "$n" == "$last" ]]; then same=$((same + 1)); else same=0; fi
    if [[ "$same" -ge 2 ]]; then return 0; fi
    last="$n"; sleep 5
  done
}

# sink NAME key=value ...: an S3 sink on MinIO that writes JSON under lab-bucket/NAME/. A value of "-"
# removes the key.
sink() {
  python3 -I - "$@" <<'PY'
import json, sys
name, extra = sys.argv[1], sys.argv[2:]
c = {
    "connector.class": "io.confluent.connect.s3.S3SinkConnector", "tasks.max": "1",
    "s3.bucket.name": "lab-bucket", "s3.region": "us-east-1",
    "store.url": "http://minio:9000", "s3.path.style.access.enabled": "true",
    "aws.access.key.id": "admin", "aws.secret.access.key": "password",
    "s3.part.size": "5242880",
    "storage.class": "io.confluent.connect.s3.storage.S3Storage",
    "format.class": "io.confluent.connect.s3.format.json.JsonFormat",
    "topics.dir": name,
    "key.converter": "org.apache.kafka.connect.storage.StringConverter",
    "value.converter": "org.apache.kafka.connect.json.JsonConverter",
    "value.converter.schemas.enable": "false",
}
for kv in extra:
    k, _, v = kv.partition("=")
    if v == "-":
        c.pop(k, None)
    else:
        c[k] = v
print(json.dumps(c))
PY
}
HOURLY=(partitioner.class=io.confluent.connect.storage.partitioner.TimeBasedPartitioner partition.duration.ms=3600000
  "path.format='year'=YYYY/'month'=MM/'day'=dd/'hour'=HH" locale=en-US timezone=UTC)
DLQ=(errors.tolerance=all errors.deadletterqueue.topic.name=dlq.deletes errors.deadletterqueue.topic.replication.factor=1
  errors.deadletterqueue.context.headers.enable=true errors.log.enable=true)
# The lines worth keeping from the sink: why a file was closed, what was committed, and every warning and error.
S3_LINES='ROTATION TRIGGERED|FILES COMMITTED|DIAGNOSTIC|is ignored|WARN|ERROR|Caused by|Exception'

kc_version() { docker run --rm --entrypoint sh "$CONNECT_IMAGE" -c 'ls /kafka/libs' 2>/dev/null | sed -nE 's/^connect-runtime-([0-9.]+)\.jar$/\1/p' | head -1; }

case "${1:-}" in
fetch)
  mkdir -p work/downloads work/plugins
  zip="confluentinc-kafka-connect-s3-$S3_VERSION.zip"
  [[ -s "work/downloads/$zip" ]] || curl -sfL --retry 3 -o "work/downloads/$zip" "$HUB/$S3_VERSION/$zip"
  want="$(curl -sf "$HUB_API/$S3_VERSION" | python3 -I -c 'import sys,json; d=json.load(sys.stdin); print(d["archive"]["md5"], d.get("release_date",""))')"
  got="$(python3 -I -c 'import hashlib,sys; print(hashlib.md5(open(sys.argv[1],"rb").read()).hexdigest())' "work/downloads/$zip")"
  echo "  $zip: $(wc -c < "work/downloads/$zip" | tr -d ' ') bytes, md5 $got; Confluent Hub lists md5 ${want% *}, released ${want#* }"
  [[ "$got" == "${want% *}" ]] || { echo "  the archive does not match the checksum Confluent Hub lists"; exit 1; }
  rm -rf "$PLUGIN" work/plugins/unzip && mkdir -p work/plugins/unzip
  unzip -q "work/downloads/$zip" -d work/plugins/unzip
  mv "work/plugins/unzip/confluentinc-kafka-connect-s3-$S3_VERSION" "$PLUGIN" && rm -rf work/plugins/unzip
  echo "  $PLUGIN: $(ls "$PLUGIN" | tr '\n' ' ')"
  echo "  the example configuration in the archive, etc/quickstart-s3.properties:"
  grep -E '^(flush\.size|s3\.part\.size|partitioner\.class|format\.class)=' "$PLUGIN/etc/quickstart-s3.properties" | sed 's/^/    /'
  ;;

up)
  [[ -d "$PLUGIN/lib" ]] || { echo "  run ./run.sh fetch first"; exit 1; }
  dc up -d --wait --quiet-pull > /dev/null 2>&1 || { dc logs --tail 30; exit 1; }
  for _ in $(seq 1 300); do curl -sf "$CONNECT/connectors" > /dev/null && break; sleep 1; done
  echo "\$ curl $CONNECT/"
  curl -s "$CONNECT/"; echo
  echo "  worker: $(dc exec -T connect java -version 2>&1 | grep -m1 version), image $CONNECT_IMAGE"
  echo "\$ curl $CONNECT/connector-plugins    (the S3 sink)"
  curl -s "$CONNECT/connector-plugins" | python3 -I -c 'import sys,json
for p in json.load(sys.stdin):
    if "s3" in p["class"].lower(): print("  %s %s %s" % (p["class"], p.get("type"), p.get("version")))'
  echo "  $(dc exec -T minio minio --version | head -1)"
  mc mb "lab/$BUCKET" | sed 's/^/  /'
  say "Defaults of the settings on this page, from GET /connector-plugins/$S3_CLASS/config"
  curl -s "$CONNECT/connector-plugins/$S3_CLASS/config" | python3 -I -c 'import sys,json
keys = ["flush.size", "rotate.interval.ms", "rotate.schedule.interval.ms", "rotate.file.on.partition.change",
        "timezone", "partitioner.class", "timestamp.extractor", "behavior.on.null.values", "report.null.values.to.dlq",
        "s3.part.size", "store.url", "s3.path.style.access.enabled", "s3.credentials.provider.class", "format.class"]
d = {c["name"]: c for c in json.load(sys.stdin)}
for k in keys:
    c = d.get(k)
    if c is None: print("  %-32s (not in this version)" % k); continue
    v = c.get("default_value")
    print("  %-32s required=%-5s default=%s" % (k, str(c.get("required")).lower(), "(none)" if v is None else repr(v)))
print("\n  The documentation the plug-in returns for five of them:")
for k in ["flush.size", "rotate.interval.ms", "rotate.schedule.interval.ms", "behavior.on.null.values", "tombstone.encoded.partition"]:
    if k in d: print("  %s: %s" % (k, " ".join(str(d[k].get("documentation", "")).split())[:700]))'
  ;;

no-flush)
  say "Topic orders with 1 partition and 100 records"
  topic orders 1
  records 1 100 | produce orders
  count orders
  say "An S3 sink with flush.size=1000 and no rotation setting"
  mark
  put s3-no-flush "$(sink s3-no-flush topics=orders flush.size=1000)"
  wait_for s3-no-flush "$RUNNING" 120
  sleep 60
  echo "  60 s later: $(state s3-no-flush)"
  files s3-no-flush
  group s3-no-flush
  logged "$S3_LINES"
  say "The DIAGNOSTIC line, which the writer of each topic partition logs every 5 minutes"
  start=$(date +%s)
  wait_log 'DIAGNOSTIC: Connector has [1-9]' 400
  echo "  waited $(( $(date +%s) - start )) s more"
  logged 'DIAGNOSTIC'
  files s3-no-flush
  say "900 more records: 1000 in the topic partition"
  mark
  records 101 1000 | produce orders
  count orders
  wait_objects s3-no-flush 1 90
  sleep $((SETTLE + 10))
  files s3-no-flush
  group s3-no-flush
  logged 'ROTATION TRIGGERED|FILES COMMITTED'
  remove s3-no-flush
  ;;

ignored)
  say "rotate.interval.ms=10000 with the default partitioner, flush.size=5000, on the 1000 records of orders"
  mark
  put s3-ignored "$(sink s3-ignored topics=orders flush.size=5000 rotate.interval.ms=10000)"
  wait_for s3-ignored "$RUNNING" 120
  sleep 60
  echo "  60 s later: $(state s3-ignored)"
  files s3-ignored
  group s3-ignored
  logged "$S3_LINES"
  remove s3-ignored
  ;;

record-time)
  say "Topic burst; TimeBasedPartitioner, timestamp.extractor=Record, rotate.interval.ms=10000, flush.size=1000"
  topic burst 1
  put s3-record-time "$(sink s3-record-time topics=burst flush.size=1000 rotate.interval.ms=10000 "${HOURLY[@]}" timestamp.extractor=Record)"
  wait_for s3-record-time "$RUNNING" 120
  sleep "$SETTLE"
  say "100 records at once, then nothing for 60 s"
  mark
  records 1 100 | produce burst
  sleep 60
  files s3-record-time
  group s3-record-time
  logged "$S3_LINES"
  say "One more record, 60 s after the others"
  mark
  records 101 101 | produce burst
  wait_objects s3-record-time 1 90
  sleep $((SETTLE + 10))
  files s3-record-time
  group s3-record-time
  logged "$S3_LINES"
  remove s3-record-time
  ;;

schedule)
  say "rotate.schedule.interval.ms=30000 and no timezone, flush.size=5000, on the 1000 records of orders"
  mark
  put s3-schedule "$(sink s3-schedule topics=orders flush.size=5000 rotate.schedule.interval.ms=30000)"
  wait_for s3-schedule 'FAILED|tasks=\[RUNNING\]' 60
  sleep 5
  echo "  $(state s3-schedule)"
  cause s3-schedule
  logged 'ConfigException' 2
  say "The same with timezone=UTC"
  mark
  t0=$(date +%s)
  put s3-schedule "$(sink s3-schedule topics=orders flush.size=5000 rotate.schedule.interval.ms=30000 timezone=UTC)"
  sleep 5
  if [[ "$(state s3-schedule)" == *FAILED* ]]; then rest POST /connectors/s3-schedule/restart; fi
  wait_for s3-schedule "$RUNNING" 120
  wait_objects s3-schedule 1 120
  echo "  first object $(( $(date +%s) - t0 )) s after the change"
  sleep $((SETTLE + 10))
  files s3-schedule
  group s3-schedule
  logged "$S3_LINES"
  say "No new records for 60 s"
  sleep 60
  files s3-schedule
  remove s3-schedule
  ;;

small-flush)
  say "flush.size=3, as in etc/quickstart-s3.properties in the archive, on the 1000 records of orders"
  mark
  put s3-small "$(sink s3-small topics=orders flush.size=3)"
  wait_for s3-small "$RUNNING" 120
  wait_objects s3-small 300 180
  wait_stable s3-small 120
  sleep "$SETTLE"
  files s3-small
  group s3-small
  echo "  'ROTATION TRIGGERED: Flush size limit reached' lines: $(countlog 'ROTATION TRIGGERED: Flush size limit reached')"
  logged 'ROTATION TRIGGERED|FILES COMMITTED' 4
  remove s3-small
  say "flush.size=500 with rotate.schedule.interval.ms=30000 and timezone=UTC, on the same 1000 records"
  mark
  put s3-sized "$(sink s3-sized topics=orders flush.size=500 rotate.schedule.interval.ms=30000 timezone=UTC)"
  wait_for s3-sized "$RUNNING" 120
  wait_objects s3-sized 2 120
  sleep $((SETTLE + 10))
  files s3-sized
  group s3-sized
  logged 'ROTATION TRIGGERED|FILES COMMITTED' 4
  remove s3-sized
  ;;

partitions)
  say "Topics trickle1 (1 partition) and trickle6 (6 partitions); S3 sinks with flush.size=1000 and rotate.schedule.interval.ms=10000, and one more on trickle6 with 60000"
  topic trickle1 1
  topic trickle6 6
  for t in trickle1 trickle6; do
    put "s3-$t" "$(sink "s3-$t" topics=$t flush.size=1000 rotate.schedule.interval.ms=10000 timezone=UTC)"
  done
  put s3-trickle6-60s "$(sink s3-trickle6-60s topics=trickle6 flush.size=1000 rotate.schedule.interval.ms=60000 timezone=UTC)"
  wait_for s3-trickle1 "$RUNNING" 120
  wait_for s3-trickle6 "$RUNNING" 120
  wait_for s3-trickle6-60s "$RUNNING" 120
  sleep "$SETTLE"
  say "3 records a second into each topic for 60 s, keyed by id"
  mark
  for t in trickle1 trickle6; do
    python3 -I -c 'import time
for i in range(1, 181):
    print("%d:{\"id\":%d,\"item\":\"item-%d\",\"qty\":%d}" % (i, i, i, i % 5 + 1), flush=True)
    time.sleep(1 / 3)' | produce_keyed "$t" &
  done
  wait
  count trickle1
  count trickle6
  say "75 s later, so that the last files of every sink close"
  sleep 75
  for t in trickle1 trickle6 trickle6-60s; do files "s3-$t"; group "s3-$t"; done
  echo "  'Scheduled time rotation' lines: $(countlog 'ROTATION TRIGGERED: Scheduled time rotation')"
  remove s3-trickle1
  remove s3-trickle6
  remove s3-trickle6-60s
  ;;

interleaved)
  say "Topic events: 200 records whose ts field alternates between 10:59:50 and 11:00:10 UTC on 2026-11-28"
  topic events 1
  python3 -I -c 'import datetime as d
a = int(d.datetime(2026, 11, 28, 10, 59, 50, tzinfo=d.timezone.utc).timestamp() * 1000)
for i in range(1, 201):
    print("{\"id\":%d,\"ts\":%d}" % (i, a if i % 2 else a + 20000))' | produce events
  count events
  base=(topics=events flush.size=1000 "${HOURLY[@]}" timestamp.extractor=RecordField timestamp.field=ts)
  say "(a) rotate.interval.ms=600000"
  mark
  put s3-interleaved "$(sink s3-interleaved "${base[@]}" rotate.interval.ms=600000)"
  wait_for s3-interleaved "$RUNNING" 120
  wait_objects s3-interleaved 150 180
  wait_stable s3-interleaved 120
  sleep "$SETTLE"
  files s3-interleaved
  group s3-interleaved
  echo "  'ROTATION TRIGGERED: Partition change rotation' lines: $(countlog 'ROTATION TRIGGERED: Partition change rotation')"
  logged 'ROTATION TRIGGERED|is ignored|WARN|ERROR' 3
  remove s3-interleaved
  say "(b) rotate.schedule.interval.ms=30000 instead of rotate.interval.ms"
  mark
  put s3-interleaved-schedule "$(sink s3-interleaved-schedule "${base[@]}" rotate.schedule.interval.ms=30000)"
  wait_for s3-interleaved-schedule "$RUNNING" 120
  wait_objects s3-interleaved-schedule 2 120
  sleep $((SETTLE + 10))
  files s3-interleaved-schedule
  group s3-interleaved-schedule
  logged 'ROTATION TRIGGERED|FILES COMMITTED' 4
  remove s3-interleaved-schedule
  say "(c) rotate.interval.ms=600000 with rotate.file.on.partition.change=false, and rotate.schedule.interval.ms=30000"
  mark
  put s3-interleaved-flag "$(sink s3-interleaved-flag "${base[@]}" rotate.interval.ms=600000 rotate.file.on.partition.change=false rotate.schedule.interval.ms=30000)"
  wait_for s3-interleaved-flag "$RUNNING" 120
  wait_objects s3-interleaved-flag 2 120
  sleep $((SETTLE + 10))
  files s3-interleaved-flag
  group s3-interleaved-flag
  logged 'ROTATION TRIGGERED|FILES COMMITTED' 4
  remove s3-interleaved-flag
  ;;

tombstone)
  say "Topic deletes: 3 records, a record with key 2 and a null value (a tombstone), 3 more records"
  topic deletes 1
  printf '%s\n' '1:{"id":1,"item":"book"}' '2:{"id":2,"item":"pen"}' '3:{"id":3,"item":"lamp"}' '2:NULL' \
    '4:{"id":4,"item":"desk"}' '5:{"id":5,"item":"chair"}' '6:{"id":6,"item":"cup"}' | produce_keyed deletes
  count deletes
  say "An S3 sink with flush.size=3 and behavior.on.null.values left at its default"
  mark
  put s3-nulls "$(sink s3-nulls topics=deletes flush.size=3)"
  wait_for s3-nulls 'FAILED' 90
  sleep 3
  cause s3-nulls
  logged 'Task threw|ERROR' 4
  files s3-nulls
  say "errors.tolerance=all and a dead letter queue on the same connector"
  mark
  apply s3-nulls "$(sink s3-nulls topics=deletes flush.size=3 "${DLQ[@]}")"
  cause s3-nulls
  files s3-nulls
  count dlq.deletes
  say "behavior.on.null.values=ignore on the same connector, without the errors settings"
  mark
  apply s3-nulls "$(sink s3-nulls topics=deletes flush.size=3 behavior.on.null.values=ignore)"
  wait_objects s3-nulls 2 60
  sleep "$SETTLE"
  echo "  $(state s3-nulls)"
  cause s3-nulls
  files s3-nulls
  group s3-nulls
  remove s3-nulls
  say "A new connector with behavior.on.null.values=ignore and the dead letter queue"
  mark
  put s3-nulls-dlq "$(sink s3-nulls-dlq topics=deletes flush.size=3 behavior.on.null.values=ignore "${DLQ[@]}")"
  wait_for s3-nulls-dlq "$RUNNING" 120
  wait_objects s3-nulls-dlq 2 60
  sleep "$SETTLE"
  echo "  $(state s3-nulls-dlq)"
  cause s3-nulls-dlq
  files s3-nulls-dlq
  count dlq.deletes
  kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic dlq.deletes --from-beginning --max-messages 1 --timeout-ms 10000 \
    --formatter-property print.key=true --formatter-property print.headers=true --formatter-property headers.separator='|' |
    python3 -I -c 'import sys
raw = sys.stdin.read().rstrip("\n")
for h in raw.split("|"):
    if "__connect.errors." in h and "stacktrace" not in h: print("  header " + h.split("\t")[-1].split("\n")[0][:300])
print("  key and value: " + " ".join(raw.split("\t")[-2:]).split("\n")[0][:200])' || true
  remove s3-nulls-dlq
  say "behavior.on.null.values=ignore again, in a connector whose object paths contain the word tombstone"
  mark
  put s3-tombstone "$(sink s3-tombstone topics=deletes flush.size=3 behavior.on.null.values=ignore)"
  wait_for s3-tombstone 'FAILED|tasks=\[RUNNING\]' 90
  sleep "$SETTLE"
  echo "  $(state s3-tombstone)"
  cause s3-tombstone
  files s3-tombstone
  say "tombstone.encoded.partition set to a value that is not in the path"
  mark
  apply s3-tombstone "$(sink s3-tombstone topics=deletes flush.size=3 behavior.on.null.values=ignore tombstone.encoded.partition=null-values)"
  wait_objects s3-tombstone 2 60
  sleep "$SETTLE"
  echo "  $(state s3-tombstone)"
  cause s3-tombstone
  files s3-tombstone
  remove s3-tombstone
  ;;

credentials)
  say "No AWS credentials: the worker environment and the connector"
  echo "  AWS_* variables in the worker: $(dc exec -T connect env | grep -c '^AWS_' || true)"
  mark
  put s3-no-creds "$(sink s3-no-creds topics=orders flush.size=100 aws.access.key.id=- aws.secret.access.key=-)"
  wait_for s3-no-creds 'FAILED|tasks=\[RUNNING\]' 120
  sleep 5
  echo "  $(state s3-no-creds)"
  cause s3-no-creds
  files s3-no-creds
  say "aws.access.key.id and aws.secret.access.key in the connector configuration"
  mark
  apply s3-no-creds "$(sink s3-no-creds topics=orders flush.size=100)"
  wait_objects s3-no-creds 10 90
  sleep "$SETTLE"
  files s3-no-creds
  remove s3-no-creds
  ;;

bucket)
  say "s3.bucket.name=no-such-bucket"
  mark
  put s3-bucket "$(sink s3-bucket topics=orders flush.size=100 s3.bucket.name=no-such-bucket)"
  wait_for s3-bucket 'FAILED|tasks=\[RUNNING\]' 120
  sleep 5
  echo "  $(state s3-bucket)"
  cause s3-bucket
  say "Create the bucket, then restart the task"
  mc mb lab/no-such-bucket | sed 's/^/  /'
  rest POST /connectors/s3-bucket/tasks/0/restart
  wait_for s3-bucket "$RUNNING" 90
  sleep "$SETTLE"
  BUCKET=no-such-bucket files s3-bucket
  remove s3-bucket
  ;;

parquet)
  say "format.class=ParquetFormat on the 1000 records of orders, which are JSON without a schema"
  mark
  put s3-parquet "$(sink s3-parquet topics=orders flush.size=100 format.class=io.confluent.connect.s3.format.parquet.ParquetFormat)"
  wait_for s3-parquet 'FAILED' 120
  sleep 3
  cause s3-parquet
  logged 'Task threw|ERROR' 3
  files s3-parquet
  remove s3-parquet
  say "Topic orders-with-schema: 300 records in the JsonConverter envelope, with schemas.enable=true"
  topic orders-with-schema 1
  python3 -I -c 'schema = "{\"type\":\"struct\",\"name\":\"orders\",\"optional\":false,\"fields\":[{\"field\":\"id\",\"type\":\"int32\",\"optional\":false},{\"field\":\"item\",\"type\":\"string\",\"optional\":false},{\"field\":\"qty\",\"type\":\"int32\",\"optional\":false}]}"
for i in range(1, 301): print("{\"schema\":%s,\"payload\":{\"id\":%d,\"item\":\"item-%d\",\"qty\":%d}}" % (schema, i, i, i % 5 + 1))' | produce orders-with-schema
  count orders-with-schema
  mark
  put s3-parquet-schema "$(sink s3-parquet-schema topics=orders-with-schema flush.size=100 format.class=io.confluent.connect.s3.format.parquet.ParquetFormat value.converter.schemas.enable=true)"
  wait_for s3-parquet-schema "$RUNNING|FAILED" 120
  wait_objects s3-parquet-schema 3 90
  sleep "$SETTLE"
  echo "  $(state s3-parquet-schema)"
  cause s3-parquet-schema
  files s3-parquet-schema
  group s3-parquet-schema
  remove s3-parquet-schema
  ;;

all)
  v="$(kc_version)"
  LOG="logs/kafka-connect-${v:-unknown}"
  mkdir -p "$LOG"
  rm -f "$LOG"/*.txt
  n=0
  for step in up no-flush ignored record-time schedule small-flush partitions interleaved tombstone credentials bucket parquet; do
    n=$((n + 1))
    file="$LOG/$(printf '%02d' "$n")-$step.txt"
    echo "== $step -> $file"
    { echo "# ./run.sh $step    Kafka Connect $v ($CONNECT_IMAGE), S3 sink $S3_VERSION    $(date -u +%Y-%m-%dT%H:%M:%SZ)"; "$0" "$step"; } > "$file" 2>&1 < /dev/null || echo "   (step exited with an error, see the file)"
  done
  connect_log | grep -E "Kafka version|Kafka Connect worker initialization|$S3_LINES" |
    grep -vE '^[[:space:]]+at |ROTATION TRIGGERED: Flush size|ROTATION TRIGGERED: Partition change|FILES COMMITTED' |
    sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9:,.]+ +//' | cut -c1-600 > "$LOG/connect-log-excerpt.txt" || true
  "$0" down
  ;;

down)
  dc down -v --remove-orphans
  ;;

*)
  sed -n '2,21p' "$0"
  exit 1
  ;;
esac
