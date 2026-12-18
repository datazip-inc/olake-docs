#!/usr/bin/env bash
# Lab: Kafka Connect converter errors. File sinks from Apache Kafka read the same records with the
# JSON converter and with the Confluent Avro converter, one setting changed at a time. Each case
# prints the task state, the exception lines of the trace, the converter set-up lines of the worker
# log and what the sink wrote.
#
#   ./run.sh fetch           download the Avro converter archive from Confluent Hub into ./work
#   ./run.sh up              start Kafka, Schema Registry and Kafka Connect; write the topics the steps read
#   ./run.sh schemas-enable  plain JSON with schemas.enable at its default, and where the fix has to go
#   ./run.sh envelope        JSON in the schema and payload envelope, with schemas.enable on and off; schema.content
#   ./run.sh key             string keys read by the worker's JSON converter
#   ./run.sh magic-byte      the Avro converter on JSON values and on string keys; the JSON converter on Avro
#   ./run.sh mixed           one JSON record among Avro records, with and without errors.tolerance=all
#   ./run.sh registry-url    the Avro converter with schema.registry.url set without the converter prefix
#   ./run.sh subject         error code 40401: a sink looks up a subject that does not exist; a source may not register
#   ./run.sh schema-id       error code 40403: the sink asks a registry that does not hold the schema ID
#   ./run.sh registry-down   the registry is stopped while sinks start, with and without errors.tolerance=all
#   ./run.sh all             every step from fetch to registry-down in order, each captured under logs/kafka-connect-<version>/
#   ./run.sh down            remove the containers (./work stays; delete it by hand)
#
# Old Kafka Connect (amd64 and arm64 builds; slow only when the amd64 build runs under emulation), with the Avro converter 7.0.1 that the
# image carries in /kafka/libs:
#   CONNECT_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh all
set -euo pipefail
cd "$(dirname "$0")"

export CONNECT_IMAGE="${CONNECT_IMAGE:-quay.io/debezium/connect:3.7.1.Final}"
legacy() { [[ "$CONNECT_IMAGE" == *:1.* ]]; }
# The connect-file jar is named after the Kafka version. The Avro converter 8.4.1 is built for Java 17,
# so the old worker (Java 11) uses the converter its image carries; AVRO_VERSION=image mounts nothing.
if legacy; then
  export KAFKA_VERSION="${KAFKA_VERSION:-3.2.0}" AVRO_VERSION="${AVRO_VERSION:-image}"
else
  export KAFKA_VERSION="${KAFKA_VERSION:-4.3.1}" AVRO_VERSION="${AVRO_VERSION:-8.4.1}"
fi
CONNECT="http://localhost:${CONNECT_PORT:-18321}"
HUB=https://hub-downloads.confluent.io/api/plugins/confluentinc/kafka-connect-avro-converter/versions
HUB_API=https://api.hub.confluent.io/api/plugins/confluentinc/kafka-connect-avro-converter/versions
PLUGIN="work/converters/$AVRO_VERSION/confluentinc-kafka-connect-avro-converter-$AVRO_VERSION"
RUNNING='RUNNING tasks=\[RUNNING\]'
MARK=0
PUT_CODE=""

# Seconds to let a connector settle. The 1.9 image needs longer, more so when its amd64 build runs under emulation.
SETTLE="${SETTLE:-$(legacy && echo 20 || echo 8)}"

dc() { docker compose "$@"; }
dcb() { docker compose --profile second-registry "$@"; }
kafka() { dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/"$@" 2>/dev/null; }
say() { printf '\n## %s\n' "$*"; }

connect_log() { dc logs --no-color --no-log-prefix connect 2>/dev/null; }
mark() { MARK=$(connect_log | wc -l | tr -d ' '); }
since_mark() { connect_log | tail -n +"$((MARK + 1))"; }
# logged PATTERN [N]: the worker log lines since the last mark that match, without the timestamp.
logged() {
  echo "--- worker log since the last mark"
  since_mark | grep -E "$1" | grep -vE '^[[:space:]]+at |^[[:space:]]+\.\.\. ' |
    sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9:,.]+ +//' | cut -c1-700 | head -n "${2:-12}" || true
  echo "---"
}
# setup NAME: which converters the worker set up for the task, and from which configuration.
setup() { logged "Set up the (key|value) converter .* for task $1-0 " 2; }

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
    for l in lines: print("    " + l[:1200])' 2>/dev/null || true
}
rest() { curl -s -o /dev/null -w "  $1 $2: HTTP %{http_code}\n" -X "$1" "$CONNECT$2"; }
put() { # connector name, configuration as JSON: create or replace the connector
  local out
  out="$(curl -s -w '\n%{http_code}' -X PUT -H 'Content-Type: application/json' --data "$2" "$CONNECT/connectors/$1/config")"
  PUT_CODE="${out##*$'\n'}"
  echo "  PUT /connectors/$1/config: HTTP $PUT_CODE"
  if [[ "$PUT_CODE" != 2* ]]; then
    echo "${out%$'\n'*}" | python3 -I -c 'import sys,json
d = json.load(sys.stdin)
print("  " + str(d.get("message", ""))[:900])
for c in d.get("configs", []):
    for e in c.get("value", {}).get("errors", []): print("  %s: %s" % (c["value"]["name"], e))' 2>/dev/null || echo "${out%$'\n'*}" | cut -c1-900
  fi
}
nlines() { dc exec -T connect sh -c "cat /tmp/$1.txt 2>/dev/null | wc -l" | tr -d ' \r'; }
lines() { # connector name: what the file sink wrote, one record per line
  echo "  /tmp/$1.txt: $(nlines "$1") lines"
  dc exec -T connect sh -c "head -n 5 /tmp/$1.txt 2>/dev/null" | cut -c1-400 | sed 's/^/    /' || true
}
# settle NAME [LINES]: wait until the task is FAILED, or the sink file has LINES lines, or the time is up.
settle() {
  local want="${2:-0}"
  for _ in $(seq 1 "$((SETTLE + 30))"); do
    if [[ "$(state "$1")" == *FAILED* ]]; then break; fi
    if [[ "$want" -gt 0 && "$(nlines "$1")" -ge "$want" ]]; then break; fi
    sleep 1
  done
  sleep 2
}
# try NAME CONFIG [LINES]: create the connector, let it run or fail, then print what happened.
try() {
  mark
  put "$1" "$2"
  [[ "$PUT_CODE" == 2* ]] || return 0
  settle "$1" "${3:-0}"
  echo "  $(state "$1")"
  cause "$1"
  setup "$1"
  lines "$1"
}
# apply NAME CONFIG [LINES]: replace the configuration; if the task is FAILED afterwards, restart it once.
apply() {
  mark
  put "$1" "$2"
  sleep "$SETTLE"
  settle "$1" "${3:-0}"
  echo "  $((SETTLE + 2)) s or more after the change: $(state "$1")"
  if [[ "$(state "$1")" == *FAILED* ]]; then
    rest POST "/connectors/$1/tasks/0/restart"
    settle "$1" "${3:-0}"
    echo "  after the restart call: $(state "$1")"
  fi
  cause "$1"
  setup "$1"
  lines "$1"
}
remove() { rest DELETE "/connectors/$1"; sleep 2; }

# Topics and records. The Kafka tools are those of the Kafka 4.3.1 broker image in both runs; the Avro
# records are written by kafka-avro-console-producer in the Schema Registry container.
topic() { kafka kafka-topics.sh --bootstrap-server kafka:9092 --create --topic "$1" --partitions 1 --replication-factor 1 | sed 's/^/  /'; }
produce() { # topic: one record per line of stdin, no key
  dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 --topic "$1" > /dev/null 2>&1
}
produce_keyed() { # topic: lines of key:value
  dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 --topic "$1" \
    --property parse.key=true --property key.separator=: > /dev/null 2>&1
}
AVRO_SCHEMA='{"type":"record","name":"Order","namespace":"lab","fields":[{"name":"id","type":"int"},{"name":"item","type":"string"},{"name":"qty","type":"int"}]}'
avro_produce() { # topic, then --property arguments: one Avro value per line of stdin, in the registry's wire format
  local t="$1"; shift
  dc exec -T -e SCHEMA_REGISTRY_HEAP_OPTS=-Xmx160m schema-registry kafka-avro-console-producer \
    --bootstrap-server kafka:9092 --topic "$t" --property schema.registry.url=http://localhost:8081 \
    --property value.schema="$AVRO_SCHEMA" "$@" 2>&1 | grep -E 'Exception|ERROR' | head -3 | sed 's/^/  producer: /' || true
}
KEYED=(--property parse.key=true --property key.separator=: --property key.serializer=org.apache.kafka.common.serialization.StringSerializer)
order() { # id: one order as plain JSON
  local items=(none book pen lamp desk chair)
  printf '{"id":%d,"item":"%s","qty":%d}\n' "$1" "${items[$1]}" $(($1 % 5 + 1))
}
# The JSON converter's own schema for the same records, used in the envelope and in schema.content.
CONNECT_SCHEMA='{"type":"struct","name":"order","optional":false,"fields":[{"field":"id","type":"int32","optional":false},{"field":"item","type":"string","optional":false},{"field":"qty","type":"int32","optional":false}]}'
envelope() { printf '{"schema":%s,"payload":%s}\n' "$CONNECT_SCHEMA" "$(order "$1")"; }
count() { # topic: its end offset, which is the number of records written to it
  local out; out="$(kafka kafka-get-offsets.sh --bootstrap-server kafka:9092 --topic "^$1\$" || true)"
  echo "  end offsets: ${out:-$1: no such topic}" | tr '\n' ' '; echo
}
group() { # connector name: the consumer group of a sink connector is connect-<name>
  local out
  out="$(dc exec -T -e KAFKA_HEAP_OPTS=-Xmx128m kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 \
    --describe --group "connect-$1" 2>&1 | grep -vE '^\s*$' || true)"
  echo "  consumer group connect-$1:"
  if [[ "$out" == *CURRENT-OFFSET* ]]; then
    echo "$out" | awk '{print "    " $1, $2, $3, $4, $5, $6}'
  else
    echo "$out" | head -2 | sed 's/^/    /'
  fi
}
first_bytes() { # topic: the first 16 bytes of the value of its first record, in hexadecimal
  echo "  first bytes of the first value in $1:"
  kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic "$1" --from-beginning --max-messages 1 --timeout-ms 15000 |
    head -c 16 | od -A n -t x1 | sed 's/^ */    /' || true
}
dlq() { # topic: the error headers of its first record (without the stack trace) and the record's value
  kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic "$1" --from-beginning --max-messages 1 --timeout-ms 15000 \
    --formatter-property print.headers=true --formatter-property headers.separator='|' |
    python3 -I -c 'import sys
raw = sys.stdin.buffer.read().decode("utf-8", "replace").rstrip("\n")
heads, _, value = raw.rpartition("\t")
for h in heads.split("|"):
    if "__connect.errors." in h and "stacktrace" not in h: print("  header " + h.split("\n")[0][:300])
print("  value  " + (repr(value[:60]) if any(ord(c) < 32 for c in value) else value[:200]))' || true
}

# Schema Registry, asked with curl from the worker container, over the same network as the converter.
# The registry image has no curl.
sr() { local p="$1"; shift; dc exec -T connect curl -s "$@" "http://schema-registry:8081$p"; echo; }
subjects() { # host: the subjects in a registry, with the version and the ID of the latest schema of each
  local h="${1:-schema-registry}" s
  for s in $(dc exec -T connect curl -s "http://$h:8081/subjects" | python3 -I -c 'import sys,json; print(" ".join(json.load(sys.stdin)))'); do
    echo "  $s: $(dc exec -T connect curl -s "http://$h:8081/subjects/$s/versions/latest" |
      python3 -I -c 'import sys,json; d=json.load(sys.stdin); print("version %s, id %s, schema %s" % (d.get("version"), d.get("id"), d.get("schema", "")[:90]))')"
  done
  echo "  ($h: $(dc exec -T connect curl -s "http://$h:8081/subjects" | python3 -I -c 'import sys,json; print(len(json.load(sys.stdin)))') subjects)"
}
wait_registry() { # host: wait until the registry answers the worker
  for _ in $(seq 1 90); do
    if dc exec -T connect curl -sf "http://$1:8081/subjects" > /dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "  ($1 did not answer in 90 s)"
}

# sink NAME key=value ...: a file sink that writes each record's value as one line to /tmp/NAME.txt
# in the worker. It sets no converter; the steps add them. A value of "-" removes the key.
sink() {
  python3 -I - "$@" <<'PY'
import json, sys
name, extra = sys.argv[1], sys.argv[2:]
c = {"connector.class": "org.apache.kafka.connect.file.FileStreamSinkConnector", "tasks.max": "1", "file": "/tmp/%s.txt" % name}
for kv in extra:
    k, _, v = kv.partition("=")
    if v == "-":
        c.pop(k, None)
    else:
        c[k] = v
print(json.dumps(c))
PY
}
JSON_VALUE=(value.converter=org.apache.kafka.connect.json.JsonConverter)
STRING_KEY=(key.converter=org.apache.kafka.connect.storage.StringConverter)
AVRO_VALUE=(value.converter=io.confluent.connect.avro.AvroConverter value.converter.schema.registry.url=http://schema-registry:8081)
AVRO_KEY=(key.converter=io.confluent.connect.avro.AvroConverter key.converter.schema.registry.url=http://schema-registry:8081)
LOG_ERRORS=(errors.log.enable=true errors.log.include.messages=true)
dlq_settings() { # topic name: errors.tolerance=all with a dead letter queue, its headers, and the log lines
  echo errors.tolerance=all "errors.deadletterqueue.topic.name=$1" errors.deadletterqueue.topic.replication.factor=1 \
    errors.deadletterqueue.context.headers.enable=true "${LOG_ERRORS[@]}"
}

kc_version() { docker run --rm --entrypoint sh "$CONNECT_IMAGE" -c 'ls /kafka/libs' 2>/dev/null | sed -nE 's/^connect-runtime-([0-9.]+)\.jar$/\1/p' | head -1; }

case "${1:-}" in
fetch)
  mkdir -p work/converters/image
  if legacy; then echo "  Kafka Connect 3.2.0 uses the Avro converter in the image's /kafka/libs; nothing to fetch"; exit 0; fi
  mkdir -p work/downloads
  zip="confluentinc-kafka-connect-avro-converter-$AVRO_VERSION.zip"
  [[ -s "work/downloads/$zip" ]] || curl -sfL --retry 3 -o "work/downloads/$zip" "$HUB/$AVRO_VERSION/$zip"
  want="$(curl -sf "$HUB_API/$AVRO_VERSION" | python3 -I -c 'import sys,json; d=json.load(sys.stdin); print(d["archive"]["md5"], d.get("release_date",""))')"
  got="$(python3 -I -c 'import hashlib,sys; print(hashlib.md5(open(sys.argv[1],"rb").read()).hexdigest())' "work/downloads/$zip")"
  echo "  $zip: $(wc -c < "work/downloads/$zip" | tr -d ' ') bytes, md5 $got; Confluent Hub lists md5 ${want% *}, released ${want#* }"
  [[ "$got" == "${want% *}" ]] || { echo "  the archive does not match the checksum Confluent Hub lists"; exit 1; }
  rm -rf "work/converters/$AVRO_VERSION" && mkdir -p "work/converters/$AVRO_VERSION"
  unzip -q "work/downloads/$zip" -d "work/converters/$AVRO_VERSION"
  echo "  $PLUGIN/lib: $(ls "$PLUGIN/lib" | grep -cE '\.jar$') jars, among them $(ls "$PLUGIN/lib" | grep -E '^kafka-connect-avro-converter' | tr '\n' ' ')"
  ;;

up)
  mkdir -p work/converters/image
  if ! legacy; then [[ -d "$PLUGIN/lib" ]] || { echo "  run ./run.sh fetch first"; exit 1; }; fi
  dc up -d --wait --quiet-pull > /dev/null 2>&1 || { dc logs --tail 30; exit 1; }
  for _ in $(seq 1 300); do curl -sf "$CONNECT/connectors" > /dev/null && break; sleep 1; done
  echo "\$ curl $CONNECT/"
  curl -s "$CONNECT/"; echo
  echo "  worker: $(dc exec -T connect java -version 2>&1 | grep -m1 version), $(dc exec -T connect uname -m | tr -d '\r'), image $CONNECT_IMAGE"
  say "Converters the worker loaded, from GET /connector-plugins?connectorsOnly=false"
  curl -s "$CONNECT/connector-plugins?connectorsOnly=false" | python3 -I -c 'import sys,json
for p in json.load(sys.stdin):
    if p.get("type") == "converter": print("  %s %s" % (p["class"], json.dumps(p.get("version"))))'
  say "Where the Avro converter comes from"
  if legacy; then
    dc exec -T connect sh -c 'ls /kafka/libs' | grep -E '^(kafka-connect-avro-converter|kafka-avro-serializer|kafka-schema-registry-client|kafka-schema-serializer)-' | sed 's/^/  \/kafka\/libs\//'
  else
    dc exec -T connect sh -c 'ls /kafka/converters/*/lib' | grep -E '^(kafka-connect-avro-converter|kafka-avro-serializer|kafka-schema-registry-client|kafka-schema-serializer)-' | sed 's/^/  \/kafka\/converters\/...\/lib\//'
    echo "  in /kafka/libs: $(dc exec -T connect sh -c 'ls /kafka/libs' | grep -cE '^kafka-connect-avro-converter-' || true) kafka-connect-avro-converter jars"
  fi
  say "The worker's own converter settings, from /kafka/config/connect-distributed.properties"
  dc exec -T connect grep -E '^(key|value)\.converter' /kafka/config/connect-distributed.properties | sed 's/^/  /'
  say "Schema Registry"
  echo "  $(dc exec -T schema-registry sh -c 'ls /usr/share/java/schema-registry' | grep -E '^kafka-schema-registry-[0-9]' | tr -d '\r'), $(dc exec -T schema-registry java -version 2>&1 | grep -m1 version)"

  say "Topics the steps read"
  for t in orders-json orders-envelope orders-extra orders-keyed orders-avro orders-mixed orders-rns; do topic "$t"; done
  for i in 1 2 3; do order "$i"; done | produce orders-json
  for i in 1 2 3; do envelope "$i"; done | produce orders-envelope
  printf '{"schema":%s,"payload":%s,"source":"web"}\n' "$CONNECT_SCHEMA" "$(order 1)" | produce orders-extra
  for i in 1 2 3; do printf 'order-%d:%s\n' "$i" "$(order "$i")"; done | produce_keyed orders-keyed
  for i in 1 2 3; do printf 'order-%d:%s\n' "$i" "$(order "$i")"; done | avro_produce orders-avro "${KEYED[@]}"
  for i in 1 2; do order "$i"; done | avro_produce orders-mixed
  order 3 | produce orders-mixed
  for i in 4 5; do order "$i"; done | avro_produce orders-mixed
  for i in 1 2 3; do order "$i"; done | avro_produce orders-rns --property value.subject.name.strategy=io.confluent.kafka.serializers.subject.RecordNameStrategy
  for t in orders-json orders-envelope orders-extra orders-keyed orders-avro orders-mixed orders-rns; do count "$t"; done
  echo "  orders-json, first record:     $(order 1)"
  echo "  orders-envelope, first record: $(envelope 1)"
  echo "  orders-keyed, first record:    key order-1, value $(order 1)"
  echo "  Avro schema of orders-avro, orders-mixed and orders-rns: $AVRO_SCHEMA"
  say "Subjects in the registry"
  subjects schema-registry
  ;;

schemas-enable)
  say "(a) orders-json, plain JSON; value.converter=JsonConverter, schemas.enable not set"
  try json-default "$(sink json-default topics=orders-json "${JSON_VALUE[@]}")"
  say "(b) The same connector with value.converter.schemas.enable=false"
  apply json-default "$(sink json-default topics=orders-json "${JSON_VALUE[@]}" value.converter.schemas.enable=false)" 3
  remove json-default
  say "(c) value.converter.schemas.enable=false without value.converter in the connector configuration"
  try json-prefix-only "$(sink json-prefix-only topics=orders-json value.converter.schemas.enable=false)"
  remove json-prefix-only
  say "(d) value.converter=JsonConverter and schemas.enable=false, without the value.converter. prefix"
  try json-bare "$(sink json-bare topics=orders-json "${JSON_VALUE[@]}" schemas.enable=false)"
  remove json-bare
  ;;

envelope)
  say "(a) orders-envelope, the schema and payload envelope; value.converter.schemas.enable=true"
  try envelope-on "$(sink envelope-on topics=orders-envelope "${JSON_VALUE[@]}" value.converter.schemas.enable=true)" 3
  remove envelope-on
  say "(b) orders-envelope with value.converter.schemas.enable=false"
  try envelope-off "$(sink envelope-off topics=orders-envelope "${JSON_VALUE[@]}" value.converter.schemas.enable=false)" 3
  remove envelope-off
  say "(c) orders-extra: the envelope with a third top-level field, \"source\"; schemas.enable=true"
  try envelope-extra "$(sink envelope-extra topics=orders-extra "${JSON_VALUE[@]}" value.converter.schemas.enable=true)"
  remove envelope-extra
  say "(d) orders-json, plain JSON; schemas.enable=true and value.converter.schema.content set to the schema"
  try json-schema-content "$(sink json-schema-content topics=orders-json "${JSON_VALUE[@]}" value.converter.schemas.enable=true "value.converter.schema.content=$CONNECT_SCHEMA")" 3
  remove json-schema-content
  ;;

key)
  say "(a) orders-keyed: keys order-1 to order-3; value.converter=JsonConverter with schemas.enable=false; no key.converter; errors.log.* on"
  try keyed "$(sink keyed topics=orders-keyed "${JSON_VALUE[@]}" value.converter.schemas.enable=false "${LOG_ERRORS[@]}")"
  logged 'Error encountered in task' 2
  say "(b) The same connector with key.converter=StringConverter"
  apply keyed "$(sink keyed topics=orders-keyed "${STRING_KEY[@]}" "${JSON_VALUE[@]}" value.converter.schemas.enable=false)" 3
  remove keyed
  ;;

magic-byte)
  first_bytes orders-json
  first_bytes orders-avro
  say "(a) orders-json, plain JSON; value.converter=AvroConverter"
  try avro-on-json "$(sink avro-on-json topics=orders-json "${AVRO_VALUE[@]}")"
  remove avro-on-json
  say "(b) orders-avro: Avro values and string keys; key.converter=AvroConverter as well; errors.log.* on"
  try avro-keys "$(sink avro-keys topics=orders-avro "${AVRO_KEY[@]}" "${AVRO_VALUE[@]}" "${LOG_ERRORS[@]}")"
  logged 'Error encountered in task' 2
  say "(c) The same connector with key.converter=StringConverter"
  apply avro-keys "$(sink avro-keys topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}")" 3
  remove avro-keys
  say "(d) orders-avro read with value.converter=JsonConverter and schemas.enable=false"
  try json-on-avro "$(sink json-on-avro topics=orders-avro "${STRING_KEY[@]}" "${JSON_VALUE[@]}" value.converter.schemas.enable=false)"
  remove json-on-avro
  ;;

mixed)
  say "(a) orders-mixed: Avro at offsets 0, 1, 3 and 4, plain JSON at offset 2; value.converter=AvroConverter"
  try mixed "$(sink mixed topics=orders-mixed "${AVRO_VALUE[@]}")"
  group mixed
  say "(b) The same connector with errors.tolerance=all and a dead letter queue"
  # shellcheck disable=SC2046
  apply mixed "$(sink mixed topics=orders-mixed "${AVRO_VALUE[@]}" $(dlq_settings dlq.orders-mixed))" 4
  sleep $((SETTLE + 2))
  group mixed
  count dlq.orders-mixed
  dlq dlq.orders-mixed
  logged 'Error encountered in task' 2
  remove mixed
  ;;

registry-url)
  say "(a) value.converter=AvroConverter, and schema.registry.url at the top level of the connector configuration"
  try avro-url "$(sink avro-url topics=orders-avro "${STRING_KEY[@]}" value.converter=io.confluent.connect.avro.AvroConverter schema.registry.url=http://schema-registry:8081)"
  logged 'Failed to start task|ConfigException' 2
  say "(b) value.converter.schema.registry.url instead"
  apply avro-url "$(sink avro-url topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}")" 3
  remove avro-url
  ;;

subject)
  say "(a) orders-rns: written with RecordNameStrategy, so its schema is under the subject lab.Order; the sink uses the default strategy"
  subjects schema-registry
  try avro-rns "$(sink avro-rns topics=orders-rns "${AVRO_VALUE[@]}")"
  say "(b) The same connector with value.converter.value.subject.name.strategy=io.confluent.kafka.serializers.subject.RecordNameStrategy"
  apply avro-rns "$(sink avro-rns topics=orders-rns "${AVRO_VALUE[@]}" value.converter.value.subject.name.strategy=io.confluent.kafka.serializers.subject.RecordNameStrategy)" 3
  remove avro-rns
  say "(c) A file source writes 3 lines to lines-avro with the Avro converter and value.converter.auto.register.schemas=false"
  dc exec -T connect sh -c 'printf "first line\nsecond line\nthird line\n" > /tmp/lines.txt'
  mark
  put lines-source "$(python3 -I -c 'import json; print(json.dumps({"connector.class": "org.apache.kafka.connect.file.FileStreamSourceConnector", "tasks.max": "1", "file": "/tmp/lines.txt", "topic": "lines-avro", "value.converter": "io.confluent.connect.avro.AvroConverter", "value.converter.schema.registry.url": "http://schema-registry:8081", "value.converter.auto.register.schemas": "false"}))')"
  wait_for lines-source 'FAILED' $((SETTLE + 30))
  sleep 2
  cause lines-source
  setup lines-source
  count lines-avro
  say "(d) Register the schema of the records, \"string\", under lines-avro-value; then restart the task"
  echo "  POST /subjects/lines-avro-value/versions: $(sr /subjects/lines-avro-value/versions -X POST -H 'Content-Type: application/vnd.schemaregistry.v1+json' --data '{"schema":"\"string\""}')"
  rest POST /connectors/lines-source/tasks/0/restart
  wait_for lines-source "$RUNNING" 60
  sleep "$SETTLE"
  echo "  $(state lines-source)"
  count lines-avro
  remove lines-source
  ;;

schema-id)
  say "Start a second registry, schema-registry-b, with its own store topic _schemas_b"
  dcb up -d --wait --quiet-pull schema-registry-b > /dev/null 2>&1 || dcb logs --tail 20 schema-registry-b
  wait_registry schema-registry-b
  subjects schema-registry-b
  say "(a) orders-avro with value.converter.schema.registry.url=http://schema-registry-b:8081"
  try avro-other-registry "$(sink avro-other-registry topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}" value.converter.schema.registry.url=http://schema-registry-b:8081)"
  say "(b) The same connector pointed at the registry the producer used"
  apply avro-other-registry "$(sink avro-other-registry topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}")" 3
  remove avro-other-registry
  dcb stop schema-registry-b > /dev/null 2>&1
  ;;

registry-down)
  say "Stop the schema registry"
  dc stop schema-registry 2>&1 | sed 's/^/  /'
  say "(a) A new sink on orders-avro while the registry is stopped"
  mark
  put avro-down "$(sink avro-down topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}")"
  t0=$(date +%s)
  wait_for avro-down "$RUNNING" 60
  sleep "$SETTLE"
  echo "  $SETTLE s later: $(state avro-down), $(nlines avro-down) lines in /tmp/avro-down.txt"
  wait_for avro-down 'FAILED' 240
  echo "  FAILED $(( $(date +%s) - t0 )) s after the connector was created"
  cause avro-down
  setup avro-down
  lines avro-down
  say "(b) Another one, with errors.tolerance=all and a dead letter queue"
  # shellcheck disable=SC2046
  try avro-down-tolerant "$(sink avro-down-tolerant topics=orders-avro "${STRING_KEY[@]}" "${AVRO_VALUE[@]}" $(dlq_settings dlq.orders-avro))"
  sleep $((SETTLE + 2))
  group avro-down-tolerant
  count dlq.orders-avro
  dlq dlq.orders-avro
  logged 'Error encountered in task' 2
  say "Start the schema registry again"
  dc start schema-registry 2>&1 | sed 's/^/  /'
  wait_registry schema-registry
  say "(a) Restart the failed task"
  mark
  rest POST /connectors/avro-down/tasks/0/restart
  settle avro-down 3
  echo "  $(state avro-down)"
  cause avro-down
  lines avro-down
  say "(b) The tolerant sink, 30 s after the registry is back"
  sleep 30
  echo "  $(state avro-down-tolerant)"
  lines avro-down-tolerant
  group avro-down-tolerant
  remove avro-down
  remove avro-down-tolerant
  ;;

all)
  v="$(kc_version)"
  LOG="logs/kafka-connect-${v:-unknown}"
  mkdir -p "$LOG"
  rm -f "$LOG"/*.txt
  n=0
  for step in fetch up schemas-enable envelope key magic-byte mixed registry-url subject schema-id registry-down; do
    file="$LOG/$(printf '%02d' "$n")-$step.txt"
    n=$((n + 1))
    echo "== $step -> $file"
    { echo "# ./run.sh $step    Kafka Connect $v ($CONNECT_IMAGE), Avro converter $AVRO_VERSION    $(date -u +%Y-%m-%dT%H:%M:%SZ)"; "$0" "$step"; } > "$file" 2>&1 < /dev/null || echo "   (step exited with an error, see the file)"
  done
  connect_log | grep -E "Kafka version|Set up the (key|value) converter|Error encountered in task|Task threw|Caused by|Exception|ERROR" |
    grep -vE '^[[:space:]]+at |^[[:space:]]+\.\.\. ' |
    sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9:,.]+ +//' | cut -c1-700 > "$LOG/connect-log-excerpt.txt" || true
  "$0" down
  ;;

down)
  dcb down -v --remove-orphans
  ;;

*)
  sed -n '2,23p' "$0"
  exit 1
  ;;
esac
