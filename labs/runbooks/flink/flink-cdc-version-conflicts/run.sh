#!/usr/bin/env bash
# Lab: Flink CDC and Flink version conflicts. A Flink SQL job reads one MySQL table with the MySQL CDC
# connector. Each case starts a Flink session cluster from one Flink image, with one set of connector
# jars in /opt/flink/lib, and prints what the SQL client, the job and the TaskManager said.
#
#   ./run.sh fetch        download the connector jars and the MySQL JDBC driver into ./work/jars, check their SHA-1
#   ./run.sh jars         what each jar is: Maven coordinates, factory class, class file versions, shaded Guava
#   ./run.sh docs         the compatibility table, the dependency notes and two FAQ entries from the Flink CDC
#                         docs, and the versions Maven Central holds under each group
#   ./run.sh images       each Flink image: Flink and Java versions, and the shaded Guava in its lib directory
#   ./run.sh up           start MySQL; it stays up for every case
#   ./run.sh cases        list the cases
#   ./run.sh case NAME    run one case
#   ./run.sh maven        build the DataStream job with Maven: an old group, a version without its Flink
#                         suffix, the old imports, the build that compiles, and the same with Guava 31 pinned
#   ./run.sh datastream   submit both built jobs to Flink 2.2.2, with no connector jar in lib/
#   ./run.sh confirm      the commands of the runbook's "Confirm the diagnosis" section, on the two-jars case
#   ./run.sh all          every step from fetch to confirm, each captured under logs/, then down
#   ./run.sh down         remove the containers and the Maven cache volume (./work stays; delete it by hand)
set -euo pipefail
cd "$(dirname "$0")"

REST="http://localhost:${FLINK_PORT:-18391}"
# Seconds to watch a job that does not print its rows.
WATCH="${WATCH:-45}"
MAVEN_IMAGE=maven:3.9.16-eclipse-temurin-17
M2_VOLUME=rbf-cdc-versions-m2

F222=flink:2.2.2-scala_2.12-java17
F231=flink:2.3.1-scala_2.12-java17
F1206=flink:1.20.6-scala_2.12-java11
F1206J8=flink:1.20.6-scala_2.12-java8
F1146=flink:1.14.6-scala_2.12-java8
F1146J11=flink:1.14.6-scala_2.12-java11
IMAGES="$F222 $F231 $F1206 $F1206J8 $F1146 $F1146J11"

# The jars, as Maven path|artifact|version. 3.1.1 and 2.4.2 are only looked at by the jars step; no case
# runs them.
JARS="
org/apache/flink|flink-sql-connector-mysql-cdc|3.7.0-2.2
org/apache/flink|flink-sql-connector-mysql-cdc|3.7.0-1.20
org/apache/flink|flink-connector-mysql-cdc|3.7.0-2.2
org/apache/flink|flink-sql-connector-mysql-cdc|3.5.0
org/apache/flink|flink-sql-connector-mysql-cdc|3.1.1
com/ververica|flink-sql-connector-mysql-cdc|3.0.1
com/ververica|flink-sql-connector-mysql-cdc|2.4.2
com/ververica|flink-sql-connector-mysql-cdc|2.2.1
com/ververica|flink-sql-connector-mysql-cdc|2.1.1
com/alibaba/ververica|flink-sql-connector-mysql-cdc|1.3.0
mysql|mysql-connector-java|8.0.27
"
DRIVER=mysql-connector-java-8.0.27.jar
C37_22=flink-sql-connector-mysql-cdc-3.7.0-2.2.jar
C37_120=flink-sql-connector-mysql-cdc-3.7.0-1.20.jar
THIN37_22=flink-connector-mysql-cdc-3.7.0-2.2.jar
C35=flink-sql-connector-mysql-cdc-3.5.0.jar
C301=flink-sql-connector-mysql-cdc-3.0.1.jar
C221=flink-sql-connector-mysql-cdc-2.2.1.jar
C211=flink-sql-connector-mysql-cdc-2.1.1.jar
C130=flink-sql-connector-mysql-cdc-1.3.0.jar

# The cases, as name|Flink image|jars mounted into /opt/flink/lib|what the case shows|extra table options.
# Flink CDC 3.1 and later carry no MySQL JDBC driver, so their cases add it, as the Flink CDC MySQL page
# says to.
CASES="
current|$F222|$C37_22 $DRIVER|the current pair: Flink CDC 3.7.0 built for Flink 2.2, on Flink 2.2.2
no-jar|$F222||no connector jar in lib
no-driver|$F222|$C37_22|Flink CDC 3.7.0 without the MySQL JDBC driver
thin-jar|$F222|$THIN37_22 $DRIVER|the DataStream connector jar flink-connector-mysql-cdc in lib instead of the SQL jar
wrong-build-on-2.2|$F222|$C37_120 $DRIVER|Flink CDC 3.7.0 built for Flink 1.20, on Flink 2.2.2
cdc-3.5-on-2.2|$F222|$C35 $DRIVER|Flink CDC 3.5.0 (Flink 1.19 and 1.20), on Flink 2.2.2
two-jars|$F222|$C35 $C37_22 $DRIVER|Flink CDC 3.5.0 left in lib next to 3.7.0 built for Flink 2.2, on Flink 2.2.2
flink-2.3|$F231|$C37_22 $DRIVER|Flink CDC 3.7.0 built for Flink 2.2, on Flink 2.3.1, which no Flink CDC release lists
current-1.20|$F1206|$C37_120 $DRIVER|Flink CDC 3.7.0 built for Flink 1.20, on Flink 1.20.6
wrong-build-on-1.20|$F1206|$C37_22 $DRIVER|Flink CDC 3.7.0 built for Flink 2.2, on Flink 1.20.6
two-groups|$F1206|$C301 $C37_120 $DRIVER|Flink CDC 3.0.1 (com.ververica) left in lib next to 3.7.0 built for Flink 1.20, on Flink 1.20.6
java8|$F1206J8|$C37_120 $DRIVER|Flink CDC 3.7.0 built for Flink 1.20, on Flink 1.20.6 with Java 8
java8-cdc-3.5|$F1206J8|$C35 $DRIVER|Flink CDC 3.5.0, on Flink 1.20.6 with Java 8
older|$F1146|$C221|the older pair: Flink CDC 2.2.1 (Flink 1.13 and 1.14), on Flink 1.14.6
cdc-2.1-on-1.14|$F1146|$C211|Flink CDC 2.1.1 (Flink 1.13), on Flink 1.14.6
cdc-2.1-legacy-source|$F1146|$C211|Flink CDC 2.1.1 with scan.incremental.snapshot.enabled = false, on Flink 1.14.6|'scan.incremental.snapshot.enabled' = 'false',
older-legacy-source|$F1146|$C221|Flink CDC 2.2.1 with scan.incremental.snapshot.enabled = false, on Flink 1.14.6|'scan.incremental.snapshot.enabled' = 'false',
cdc-1.3-on-1.14|$F1146|$C130|Flink CDC 1.3.0 (Flink 1.12), on Flink 1.14.6
cdc-3.7-on-1.14-java11|$F1146J11|$C37_120 $DRIVER|Flink CDC 3.7.0 built for Flink 1.20, on Flink 1.14.6 with Java 11
cdc-2.1-on-1.14-java11|$F1146J11|$C211|Flink CDC 2.1.1, on Flink 1.14.6 with Java 11
cdc-1.3-on-1.14-java11|$F1146J11|$C130|Flink CDC 1.3.0, on Flink 1.14.6 with Java 11
"

dc() { docker compose "$@"; }
# dcc: Compose with the jars of the current case (work/case.yml).
dcc() { docker compose -f docker-compose.yml -f work/case.yml "$@"; }
say() { printf '\n## %s\n' "$*"; }
stamp() { date -u '+%Y-%m-%d %H:%M:%S UTC'; }
sql() { printf '%s\n' "$1"; dc exec -T source mysql -uroot -prootpw --table -e "$1" 2>&1 | grep -v 'Using a password' || true; }
val() { dc exec -T source mysql -uroot -prootpw -N -B -e "$1" 2>/dev/null || true; }
json() { python3 -I -c "import json,sys; d=json.load(sys.stdin); $1"; }
case_names() { grep -v '^$' <<<"$CASES" | cut -d'|' -f1; }
# no_frames: drop stack frames and blank lines, cut long lines.
no_frames() { grep -a -v -E '^[[:space:]]+at |^[[:space:]]+\.\.\. [0-9]+ more|^[[:space:]]*$' | cut -c1-900 || true; }
# client_output: the SQL client's output without colour codes, the echo of each statement and the start-up
# warnings of the terminal library and the JVM.
client_output() {
  perl -pe 's/\e\[[0-9;]*m//g' | sed -E 's/^(Flink SQL> )+//' | grep -a -v -x -F -f work/job.sql |
    grep -a -v -E '^> |^WARNING: (Unknown module|An illegal reflective|Illegal reflective|Please consider reporting|Use --illegal-access|All illegal access)|org\.jline|Unable to create a system terminal|^Command history file' |
    no_frames
}

# printed: the rows the job printed to the TaskManager's standard output. The SQL sink prefixes them with
# its identifier, the DataStream job prints Debezium JSON.
printed_all() { dcc logs --no-log-prefix taskmanager 2>&1 | grep -a -E '^customers> |"op":"[crud]"' || true; }
printed_count() { printed_all | wc -l | tr -d ' '; }

state() { curl -s -m 5 "$REST/jobs/$1" | json "print(d.get('state', d))" 2>/dev/null || echo "?"; }
restarts() { curl -s -m 5 "$REST/jobs/$1/metrics?get=numRestarts" | json "print(d[0]['value'] if d else '?')" 2>/dev/null || echo "?"; }
cancel() {
  local st; st="$(state "$1")"
  if [[ "$st" == FAILED || "$st" == FINISHED || "$st" == CANCELED ]]; then echo "the job ended by itself: $st"; return 0; fi
  curl -s -m 10 -X PATCH "$REST/jobs/$1?mode=cancel" > /dev/null || true
  sleep 3
  echo "state after cancel: $(state "$1")"
}

wait_cluster() {
  local i n=""
  for i in $(seq 1 120); do
    n="$(curl -s -m 2 "$REST/overview" | json "print(d.get('taskmanagers', 0))" 2>/dev/null || true)"
    [[ "$n" == 1 ]] && break
    sleep 1
  done
  if [[ "$n" != 1 ]]; then echo "(the cluster did not come up within 120 s)"; return 1; fi
  curl -s "$REST/overview" | json "print('Flink %s, commit %s, %s TaskManager, %s slots' % (d['flink-version'], d['flink-commit'], d['taskmanagers'], d['slots-total']))"
}

# The newest exception of the job, from the REST API, without stack frames.
exceptions() {
  say "the newest exception of the job, from the REST API (stack frames left out)"
  curl -s -m 10 "$REST/jobs/$1/exceptions?maxExceptions=5" | json "
h = d.get('exceptionHistory') or {}
es = h.get('entries') or []
print('exceptions recorded: %d%s' % (len(es), ' (truncated)' if h.get('truncated') else ''))
st = es[0].get('stacktrace', '') if es else d.get('root-exception') or ''
if es: print('task:', es[0].get('taskName'))
keep = [l for l in st.split('\n') if l.strip() and not l.lstrip().startswith('at ') and not l.lstrip().startswith('...')]
for l in keep[:20]: print('  ' + l[:900])
" 2>/dev/null || echo "(no answer from the REST API)"
}

# The lines of a container log that name an exception or an error, once each, without timestamps.
log_errors() {
  dcc logs --no-log-prefix "$1" > "work/$1.log" 2>&1 || true
  grep -a -E 'Exception|Error|ERROR' "work/$1.log" | no_frames |
    sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:,]+ +//; s/#[0-9]+ \([0-9a-f_]+\)/#N/' | awk '!seen[$0]++' | head -n "${2:-12}" || true
}

# The connector jars on the JobManager class path, in the order the start script put them.
classpath() {
  dcc logs --no-log-prefix jobmanager > work/jobmanager.log 2>&1 || true
  grep -a -m1 ' Classpath: ' work/jobmanager.log | sed -E 's/.* Classpath: //' | tr ':' '\n' |
    awk '{n++} /cdc|mysql-connector/ {printf "  position %d: %s\n", n, $0} END {printf "  (%d entries in all)\n", n}' || true
}

# write_case JARS: work/case.yml mounts the jars into /opt/flink/lib of both Flink containers.
write_case() {
  mkdir -p work/datastream
  if [[ -z "$1" ]]; then echo "services: {}" > work/case.yml; return; fi
  {
    echo "services:"
    for svc in jobmanager taskmanager; do
      echo "  $svc:"
      echo "    volumes:"
      for j in $1; do echo "      - ./work/jars/$j:/opt/flink/lib/$j:ro"; done
    done
  } > work/case.yml
}

# start_flink IMAGE JARS: a fresh session cluster from IMAGE with JARS in /opt/flink/lib.
start_flink() {
  write_case "$2"
  dcc rm -sf jobmanager taskmanager > /dev/null 2>&1 || true
  FLINK_IMAGE="$1" dcc up -d jobmanager taskmanager > /dev/null 2>&1
  echo "Flink image: $1"
  wait_cluster || return 1
  echo "Java: $(dcc exec -T taskmanager java -version 2>&1 | head -1)"
  echo "connector jars mounted into /opt/flink/lib: ${2:-none}"
  echo "connector jars on the JobManager class path:"
  classpath
  return 0
}
stop_flink() { dcc rm -sf jobmanager taskmanager > /dev/null 2>&1 || true; }

# watch JOB: the job every 5 seconds. Once it has printed the 4 rows of the table, one row is inserted,
# and the watch ends when that row is printed too.
watch_job() {
  local id=$1 t=0 n inserted=""
  say "the job, every 5 seconds"
  while (( t <= WATCH + 60 )); do
    n="$(printed_count)"
    printf '%s  after %3d s: %-11s restarts %-4s rows printed %s\n' "$(date -u +%H:%M:%S)" "$t" "$(state "$id")" "$(restarts "$id")" "$n"
    if [[ "$n" -ge 4 && -z "$inserted" ]]; then
      dc exec -T source mysql -uroot -prootpw -e "INSERT INTO inventory.customers (first_name, last_name, email) VALUES ('Zoe', 'Late', 'zoe@example.com');" 2>/dev/null
      echo "          one row inserted: Zoe Late"
      inserted=yes
    fi
    [[ -n "$inserted" && "$n" -ge 5 ]] && break
    [[ -z "$inserted" && "$t" -ge "$WATCH" ]] && break
    sleep 5; t=$((t + 5))
  done
  say "rows the job printed"
  printed_all | cut -c1-400; echo "rows: $(printed_count)"
}

run_case() {
  local line img jars what options id out
  line="$(grep -E "^$1\|" <<<"$CASES" || true)"
  if [[ -z "$line" ]]; then echo "unknown case: $1 (./run.sh cases lists them)"; exit 1; fi
  IFS='|' read -r _ img jars what options <<<"$line"
  say "case $1: $what"
  echo "started $(stamp)"
  start_flink "$img" "$jars" || { stop_flink; return 0; }
  # Every case reads the same 4 rows.
  dc exec -T source mysql -uroot -prootpw -e "DELETE FROM inventory.customers WHERE id > 4;" 2>/dev/null

  say "the SQL job is submitted with the SQL client"
  python3 -I - "$1" "$options" <<'EOF2'
import sys
t = open("sql/job.sql.tmpl").read().replace("@NAME@", sys.argv[1]).replace("@OPTIONS@", sys.argv[2])
open("work/job.sql", "w").write(t)
EOF2
  if [[ -n "$options" ]]; then echo "extra table option: $options"; fi
  dcc cp work/job.sql jobmanager:/tmp/job.sql > /dev/null 2>&1
  out="$(dcc exec -T jobmanager ./bin/sql-client.sh -f /tmp/job.sql 2>&1 || true)"
  printf '%s\n' "$out" > "work/sql-client-$1.out"
  say "what the SQL client printed (stack frames left out)"
  printf '%s\n' "$out" | client_output | head -70 || true
  id="$(grep -a -o -E 'Job ID: [0-9a-f]{32}' <<<"$out" | tail -1 | awk '{print $3}' || true)"
  if [[ -z "$id" ]]; then
    say "no job was submitted"
  else
    echo "job id $id"
    watch_job "$id"
    exceptions "$id"
    say "TaskManager log: lines that name an exception or an error"
    log_errors taskmanager
    cancel "$id"
  fi
  stop_flink
  echo "ended $(stamp)"
}

# mvn_build LABEL JAR MAVEN-ARGS: build the DataStream job in a Maven container, print the result and
# keep the job jar as work/datastream/JAR.
mvn_build() {
  local label=$1 jar=$2 out; shift 2
  say "$label"
  echo "mvn -B -ntp package $*"
  out="$(docker run --rm -v "$PWD/datastream:/src:ro" -v "$PWD/work/datastream:/out" -v "$M2_VOLUME:/root/.m2" "$MAVEN_IMAGE" \
    bash -c 'jar=$1; shift; rm -rf /build && cp -r /src /build && cd /build && mvn -B -ntp package "$@"; rc=$?; [ -f target/cdc-job.jar ] && cp target/cdc-job.jar "/out/$jar"; exit $rc' _ "$jar" "$@" 2>&1)" || true
  printf '%s\n' "$out" | grep -a -E '^\[ERROR\]|BUILD (SUCCESS|FAILURE)|Including (org.apache.flink:flink-shaded-guava|org.apache.flink:flink-connector-mysql-cdc|com.ververica|mysql:mysql-connector-java)' |
    grep -v -E '^\[ERROR\] *$|^\[ERROR\] (To see the full|Re-run Maven|For more information|-> \[Help)' | cut -c1-600 | head -20 || true
}

# mvn_tree MAVEN-ARGS: where the build's flink-shaded-guava comes from.
mvn_tree() {
  say "where flink-shaded-guava comes from: mvn dependency:tree -Dverbose $*"
  docker run --rm -v "$PWD/datastream:/src:ro" -v "$M2_VOLUME:/root/.m2" "$MAVEN_IMAGE" \
    bash -c 'rm -rf /build && cp -r /src /build && cd /build && mvn -B -ntp dependency:tree -Dverbose "$@"' _ "$@" 2>&1 |
    grep -a -E '^\[INFO\] [+\\]- |flink-shaded-guava|BUILD' | sed -E 's/^\[INFO\] //' | awk '!seen[$0]++' | cut -c1-300 || true
}

# jar_contents JAR: what the job jar carries.
jar_contents() {
  python3 -I - "work/datastream/$1" <<'EOF2'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); names = z.namelist()
print("%s: %d entries" % (sys.argv[1].split("/")[-1], len(names)))
for g in ("guava31", "guava33"):
    print("  %-48s %s" % ("flink-shaded %s ThreadFactoryBuilder:" % g, "yes" if "org/apache/flink/shaded/%s/com/google/common/util/concurrent/ThreadFactoryBuilder.class" % g in names else "no"))
for label, test in (("Flink CDC classes (org.apache.flink.cdc)", lambda n: n.startswith("org/apache/flink/cdc/")),
                    ("Debezium MySQL connector classes", lambda n: n.startswith("io/debezium/connector/mysql/")),
                    ("MySQL JDBC driver", lambda n: n == "com/mysql/cj/jdbc/Driver.class")):
    print("  %-48s %s" % (label + ":", "yes" if any(test(n) for n in names) else "no"))
EOF2
}

case "${1:-}" in
fetch)
  mkdir -p work/jars
  grep -v '^$' <<<"$JARS" | while IFS='|' read -r g a v; do
    f="$a-$v.jar"; url="https://repo1.maven.org/maven2/$g/$a/$v/$f"
    [[ -f "work/jars/$f" ]] || curl -sS -f -o "work/jars/$f" "$url"
    local_sha="$(shasum -a 1 "work/jars/$f" | cut -d' ' -f1)"; remote_sha="$(curl -s "$url.sha1" | cut -c1-40)"
    printf '%-48s %s  %s\n' "$f" "$local_sha" "$([[ "$local_sha" == "$remote_sha" ]] && echo "same SHA-1 as Maven Central" || echo "SHA-1 DIFFERS from Maven Central ($remote_sha)")"
  done
  ;;

jars)
  say "what each jar is"
  python3 -I - work/jars $(grep -v '^$' <<<"$JARS" | awk -F'|' '{print $2"-"$3".jar"}') <<'EOF'
import collections, os, re, sys, zipfile
folder = sys.argv[1]
for name in sys.argv[2:]:
    path = folder + "/" + name
    z = zipfile.ZipFile(path)
    names = z.namelist()
    print("\n%s (%.1f MB)" % (name, os.path.getsize(path) / 1e6))
    poms = [n for n in names if re.match(r"META-INF/maven/[^/]+/(flink-sql-connector-mysql-cdc|flink-connector-mysql-cdc|mysql-connector-java)/pom\.properties$", n)]
    if not poms: print("  Maven coordinates inside: none recorded")
    for p in poms:
        t = z.read(p).decode()
        g = re.search(r"groupId=(.+)", t).group(1).strip(); a = re.search(r"artifactId=(.+)", t).group(1).strip(); v = re.search(r"version=(.+)", t).group(1).strip()
        print("  Maven coordinates inside: %s:%s:%s" % (g, a, v))
    svc = "META-INF/services/org.apache.flink.table.factories.Factory"
    factories = [l.strip() for l in z.read(svc).decode().splitlines() if l.strip() and not l.startswith("#")] if svc in names else []
    print("  table factories it registers: %s" % (", ".join(factories) or "none"))
    root = None
    for prefix in ("org/apache/flink/cdc/", "com/ververica/cdc/", "com/alibaba/ververica/cdc/"):
        if any(n.startswith(prefix) for n in names): root = prefix; break
    if root:
        majors = collections.Counter()
        for n in names:
            if n.startswith(root) and n.endswith(".class") and "/shaded/" not in n:
                b = z.read(n); majors[int.from_bytes(b[6:8], "big")] += 1
        java = {52: "Java 8", 53: "Java 9", 55: "Java 11", 61: "Java 17"}
        print("  connector classes under %s: class file versions %s" % (root.rstrip("/").replace("/", "."), ", ".join("%d (%s) x%d" % (k, java.get(k, "?"), v) for k, v in sorted(majors.items()))))
    carried = sorted({m.group(1) for n in names for m in [re.match(r"org/apache/flink/shaded/(guava\d+)/", n)] if m})
    tfb = [g for g in carried if "org/apache/flink/shaded/%s/com/google/common/util/concurrent/ThreadFactoryBuilder.class" % g in names]
    refs = collections.Counter()
    for n in names:
        if n.endswith(".class") and not n.startswith("org/apache/flink/shaded/"):
            for m in set(re.findall(rb"org/apache/flink/shaded/(guava\d+)/", z.read(n))): refs[m.decode()] += 1
    print("  flink-shaded Guava it carries: %s%s" % (", ".join(carried) or "none", (" (with ThreadFactoryBuilder)" if tfb else "") if carried else ""))
    print("  flink-shaded Guava its classes use: %s" % (", ".join("%s in %d classes" % kv for kv in sorted(refs.items())) or "none"))
    if root:
        own = sorted(n[:-6].replace("/", ".") for n in names if n.startswith("org/apache/flink/") and n.endswith(".class")
                     and not n.startswith(("org/apache/flink/cdc/", "org/apache/flink/shaded/")) and "$" not in n)
        print("  Flink classes it carries outside org.apache.flink.cdc: %d%s" % (len(own), (": " + ", ".join(own))[:1500] if own else ""))
        deb = "META-INF/maven/io.debezium/debezium-core/pom.properties"
        print("  Debezium MySQL connector inside: %s%s" % ("yes" if "io/debezium/connector/mysql/MySqlConnector.class" in names else "no",
              (", debezium-core " + re.search(r"version=(.+)", z.read(deb).decode()).group(1).strip()) if deb in names else ""))
        src = [n for n in names if n.endswith("org/apache/kafka/connect/source/SourceRecord.class")]
        print("  Kafka Connect SourceRecord inside: %s" % (src[0][:-6].replace("/", ".") if src else "no"))
        print("  MySQL JDBC driver inside: %s" % ("yes" if "com/mysql/cj/jdbc/Driver.class" in names else "no"))
EOF
  ;;

docs)
  say "fetched $(stamp)"
  python3 -I - <<'EOF'
import html, re, urllib.request
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=60).read().decode("utf-8")
def text(t):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", t, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t)))

url = "https://nightlies.apache.org/flink/flink-cdc-docs-stable/docs/connectors/flink-sources/overview/"
t = get(url)
print("\n## the Flink versions each Flink CDC release supports\n" + url)
seg = t[t.find("Supported Flink Versions"):]
for r in re.findall(r"<tr.*?</tr>", re.search(r"<table.*?</table>", seg, flags=re.S).group(0), flags=re.S):
    print("  " + " | ".join(html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r, flags=re.S)))

url = "https://nightlies.apache.org/flink/flink-cdc-docs-stable/docs/connectors/flink-sources/mysql-cdc/"
t = text(get(url))
print("\n## the MySQL CDC connector page\n" + url)
m = re.search(r"Maven dependency.*?<\s*version\s*>\s*(\S+)\s*<", t)
print("  the version in its Maven dependency snippet: %s" % (m.group(1) if m else "(not found)"))
for k in ("Download flink-sql-connector-mysql-cdc and put it under", "Since MySQL Connector", "JDBC Driver:"):
    i = t.find(k)
    print("  " + (t[i:i + 420].strip() if i >= 0 else "(%s: not found)" % k))

url = "https://nightlies.apache.org/flink/flink-cdc-docs-stable/docs/faq/faq/"
t = text(get(url))
print("\n## the Flink CDC FAQ\n" + url)
for q in ("Q2: When should I use Flink SQL connector", "Q3: Why change the package name"):
    i = t.find(q); j = t.find(" Q", i + 5)
    print("  " + (t[i:j].strip() if i >= 0 else "(%s: not found)" % q))

for group in ("com/alibaba/ververica", "com/ververica", "org/apache/flink"):
    for artifact in ("flink-sql-connector-mysql-cdc", "flink-connector-mysql-cdc"):
        url = "https://repo1.maven.org/maven2/%s/%s/maven-metadata.xml" % (group, artifact)
        try:
            vs = re.findall(r"<version>([^<]+)</version>", get(url))
        except Exception as e:
            vs = ["(%s)" % e]
        print("\nMaven Central, %s:%s: %s" % (group.replace("/", "."), artifact, " ".join(vs)))
EOF
  ;;

images)
  for img in $IMAGES; do
    say "$img"
    docker image inspect "$img" > /dev/null 2>&1 || docker pull -q "$img" > /dev/null
    docker image inspect --format 'image {{.Id}}, {{.Os}}/{{.Architecture}}' "$img"
    docker run --rm --entrypoint java "$img" -version 2>&1 | head -1
    rm -rf work/lib-tmp && mkdir -p work/lib-tmp
    cid="$(docker create "$img")"; docker cp "$cid:/opt/flink/lib/." work/lib-tmp/ > /dev/null; docker rm "$cid" > /dev/null
    python3 -I - work/lib-tmp <<'EOF'
import os, re, sys, zipfile
d = sys.argv[1]
for n in sorted(os.listdir(d)):
    if not n.endswith(".jar"): continue
    z = zipfile.ZipFile(os.path.join(d, n)); names = z.namelist()
    guava = sorted({m.group(1) for x in names for m in [re.match(r"org/apache/flink/shaded/(guava\d+)/", x)] if m})
    base = "org/apache/flink/connector/base/source/reader/SourceReaderBase.class" in names
    print("  lib/%-46s %s%s" % (n, ("flink-shaded Guava: " + ", ".join(guava)) if guava else "", ("  (has the flink-connector-base classes)" if base else "")))
EOF
    rm -rf work/lib-tmp
  done
  ;;

up)
  mkdir -p work/datastream
  dc up -d --wait source > /dev/null 2>&1
  sql "SELECT VERSION() AS version, @@log_bin AS log_bin, @@binlog_format AS binlog_format, @@binlog_row_image AS binlog_row_image;"
  sql "SELECT * FROM inventory.customers;"
  sql "SELECT user, plugin FROM mysql.user WHERE user = 'flinkcdc';"
  ;;

cases)
  grep -v '^$' <<<"$CASES" | awk -F'|' '{printf "%-24s %-32s %s\n", $1, $2, $4}'
  ;;

case)
  run_case "${2:?case name}"
  ;;

maven)
  docker image inspect "$MAVEN_IMAGE" > /dev/null 2>&1 || docker pull -q "$MAVEN_IMAGE" > /dev/null
  mkdir -p work/datastream && rm -f work/datastream/*.jar
  mvn_build "the 3.x connector under the old group, com.ververica" none.jar -Dcdc.group=com.ververica -Dcdc.version=3.1.1
  mvn_build "the version in the MySQL CDC page's Maven snippet, 3.7.0, with no Flink suffix" none.jar -Dcdc.version=3.7.0
  mvn_build "org.apache.flink:flink-connector-mysql-cdc:3.7.0-2.2 with the imports of Flink CDC 3.0" none.jar -Dsrc=src/old
  mvn_build "org.apache.flink:flink-connector-mysql-cdc:3.7.0-2.2 with the imports of Flink CDC 3.1 and later" cdc-job.jar
  mvn_tree
  say "what the job jar carries"
  jar_contents cdc-job.jar
  mvn_build "the same build with flink-shaded-guava 31.1-jre-17.0 declared in the job's pom" cdc-job-guava31.jar -DpinGuava
  mvn_tree -DpinGuava
  say "what the job jar carries"
  jar_contents cdc-job-guava31.jar
  ;;

datastream)
  for jar in cdc-job.jar cdc-job-guava31.jar; do
    [[ -f "work/datastream/$jar" ]] || { echo "work/datastream/$jar is missing: run ./run.sh maven first"; exit 1; }
    say "the DataStream job $jar on $F222, with no connector jar in lib"
    start_flink "$F222" "" || { stop_flink; continue; }
    dc exec -T source mysql -uroot -prootpw -e "DELETE FROM inventory.customers WHERE id > 4;" 2>/dev/null
    out="$(dcc exec -T jobmanager ./bin/flink run -d "/job/$jar" 2>&1 || true)"
    say "what flink run printed (stack frames and JVM start-up warnings left out)"
    printf '%s\n' "$out" | grep -a -v '^WARNING: Unknown module' | no_frames | head -40 || true
    id="$(grep -a -o -E 'JobID [0-9a-f]{32}' <<<"$out" | tail -1 | awk '{print $2}' || true)"
    if [[ -n "$id" ]]; then
      echo "job id $id"
      watch_job "$id"
      exceptions "$id"
      say "TaskManager log: lines that name an exception or an error"
      log_errors taskmanager
      cancel "$id"
    else
      say "no job was submitted"
    fi
    stop_flink
  done
  ;;

confirm)
  # The same set-up as the two-jars case. Each command is printed with a $ and run as the runbook shows
  # it, with the lab's container names and REST port.
  JM=rbf-cdc-versions-jobmanager-1; TM=rbf-cdc-versions-taskmanager-1; PORT="${FLINK_PORT:-18391}"
  show() { printf '\n$ %s\n' "$1"; bash -c "$1" 2>&1 | cut -c1-500 | head -n "${2:-20}" || true; echo; }
  say "a cluster with Flink CDC 3.5.0 and 3.7.0 built for Flink 2.2 in lib, as in the two-jars case"
  start_flink "$F222" "$C35 $C37_22 $DRIVER" > /dev/null || { stop_flink; exit 0; }
  dc exec -T source mysql -uroot -prootpw -e "DELETE FROM inventory.customers WHERE id > 4;" 2>/dev/null
  say "1. the Flink and Java versions"
  show "curl -s localhost:$PORT/overview | jq -r '.\"flink-version\"'"
  show "docker exec $TM java -version"
  say "2. the connector jars in lib, and their order on the class path"
  show "docker exec $JM ls /opt/flink/lib"
  show "docker logs $JM 2>&1 | grep -m1 ' Classpath: ' | sed 's/.* Classpath: //' | tr ':' '\n' | grep -n -E 'cdc|mysql-connector'"
  say "3. the release and build of each connector jar"
  for j in "$C35" "$C37_22"; do show "unzip -p work/jars/$j 'META-INF/maven/*/flink-sql-connector-mysql-cdc/pom.properties'"; done
  say "4. the relocated Guava in Flink and in the connector jar"
  show "docker cp $JM:/opt/flink/lib/flink-dist-2.2.2.jar work/"
  show "unzip -l work/flink-dist-2.2.2.jar | grep -o 'org/apache/flink/shaded/guava[0-9]*' | sort -u"
  show "unzip -l work/jars/$C37_22 | grep -o 'org/apache/flink/shaded/guava[0-9]*' | sort -u"
  rm -f work/flink-dist-2.2.2.jar
  say "5. a job that was accepted: its newest exception and its restarts"
  python3 -I - confirm "" <<'EOF2'
import sys
t = open("sql/job.sql.tmpl").read().replace("@NAME@", sys.argv[1]).replace("@OPTIONS@", sys.argv[2])
open("work/job.sql", "w").write(t)
EOF2
  dcc cp work/job.sql jobmanager:/tmp/job.sql > /dev/null 2>&1
  out="$(dcc exec -T jobmanager ./bin/sql-client.sh -f /tmp/job.sql 2>&1 || true)"
  id="$(grep -a -o -E 'Job ID: [0-9a-f]{32}' <<<"$out" | tail -1 | awk '{print $3}' || true)"
  echo "the SQL client submitted job ${id:-(none)}; 30 seconds later:"
  sleep 30
  if [[ -n "$id" ]]; then
    show "curl -s localhost:$PORT/jobs/$id/exceptions | jq -r '.exceptionHistory.entries[0].stacktrace' | grep -v -E '^\s+(at |\.\.\.)'" 6
    # The metric is empty while the job is between two attempts, so ask again until it has a value.
    for _ in 1 2 3 4 5 6 7 8 9 10; do [[ "$(curl -s "localhost:$PORT/jobs/$id/metrics?get=numRestarts")" != "[]" ]] && break; sleep 1; done
    show "curl -s 'localhost:$PORT/jobs/$id/metrics?get=numRestarts'"
    cancel "$id"
  fi
  stop_flink
  ;;

all)
  mkdir -p logs
  i=0
  step() { i=$((i + 1)); local f; f="$(printf '%02d-%s' "$i" "$1")"; shift; echo "== $f $(date -u +%H:%M:%S)"; "$0" "$@" > "logs/$f.txt" 2>&1 || true; }
  step fetch fetch; step jars jars; step docs docs; step images images; step up up
  for c in $(case_names); do step "$c" case "$c"; done
  step maven maven; step datastream datastream; step confirm confirm
  "$0" down > /dev/null 2>&1 || true
  ;;

down)
  write_case ""
  dc down -v --remove-orphans
  docker volume rm "$M2_VOLUME" > /dev/null 2>&1 || true
  rm -f work/case.yml work/job.sql work/sql-client-*.out
  ;;

*)
  sed -n '2,20p' "$0"; exit 1 ;;
esac
