#!/usr/bin/env bash
# Lab: Airbyte on Docker Compose is no longer supported; move to abctl and fix its install errors.
# Part 1 runs Airbyte 0.63.13 with Docker Compose, the release the last run-ab-platform.sh deploys.
# Part 2 runs abctl v0.30.4 (current) and v0.24.0 (December 2024). abctl installs Airbyte with Helm into
# a kind cluster that runs inside one Docker container.
#
#   ./run.sh fetch          abctl v0.30.4 and v0.24.0 for this machine into ./work/bin, checked against the
#                           release checksums; the last run-ab-platform.sh and the Compose files it downloads
#   ./run.sh docs           what Airbyte's repositories, docs, Helm repositories and Docker Hub hold today
#   ./run.sh compose-up     start Airbyte 0.63.13 with Docker Compose, wait for its health check, rename the
#                           workspace so that a migration can be checked later
#   ./run.sh compose-newer  the same Compose files with VERSION set to the newest Airbyte release
#   ./run.sh port-in-use    abctl local install while the Compose stack holds port 8000, with both versions
#   ./run.sh flags          --migrate, a missing --values file, an IP address for --host and an unreachable
#                           Docker daemon; none of them creates a cluster
#   ./run.sh compose-down   stop the Compose stack; its volumes stay, so the database can be migrated
#   ./run.sh old-install    abctl v0.24.0 migrates the Compose database and installs chart 1.3.1; stopped with
#                           an interrupt after WATCH_OLD minutes (default 65)
#   ./run.sh old-fix        the same install with the MinIO image override of Airbyte's docs
#   ./run.sh old-fix-2      Airbyte's steps for an existing installation (set the MinIO image, delete the
#                           stuck pod), then the install with the MinIO and pod sweeper overrides
#   ./run.sh upgrade        abctl v0.30.4 local install on top of the v0.24.0 installation
#   ./run.sh upgrade-bridge chart 1.6.9 after the failed upgrade, as Airbyte's chart V2 page orders
#   ./run.sh upgrade-fix    abctl local uninstall, which keeps the data, then abctl local install
#   ./run.sh fresh          abctl v0.30.4 on a clean state: uninstall --persisted, then local install
#   ./run.sh confirm        the commands of the runbook's "Confirm the diagnosis" section
#   ./run.sh old-timeout    the install of old-install without --migrate, left to run until abctl ends it
#   ./run.sh capture STEP   run one step and write its output to logs/NN-STEP.txt
#   ./run.sh all            every step from fetch to old-timeout, each captured under logs/, then down
#   ./run.sh down           remove the kind cluster, the Compose stack and its volumes, and ./work/home
#
# abctl keeps its state in $HOME/.airbyte/abctl. Here HOME is ./work/home for every abctl call, so the
# lab never touches an installation of your own; the kind cluster and its container names are the
# usual ones (airbyte-abctl, airbyte-abctl-control-plane), so remove your own installation first.
set -euo pipefail
cd "$(dirname "$0")"

NEW=v0.30.4
OLD=v0.24.0
# The chart abctl v0.24.0 installed when it was current (Airbyte 1.3.1), and the newest 1.6 chart, the V1
# line Airbyte's chart V2 page asks for before moving to V2.
OLD_CHART=1.3.1
BRIDGE_CHART=1.6.9
# The newest Airbyte release on the day of the run, for compose-newer.
NEWEST=2.6.0
# The last commit of run-ab-platform.sh before Airbyte removed it (Bump Airbyte version to 0.64.7).
SCRIPT_COMMIT=d91d934f81ad3c2fe3844b910f9634a32c00e480
WATCH="${WATCH:-10}"
STEPS="fetch docs compose-up compose-newer port-in-use flags compose-down old-install old-fix old-fix-2 upgrade upgrade-bridge upgrade-fix fresh confirm old-timeout"

RAW=https://raw.githubusercontent.com
LAB_HOME="$PWD/work/home"
KCFG="$LAB_HOME/.airbyte/abctl/abctl.kubeconfig"
NS=airbyte-abctl
# abctl's own telemetry is off when DO_NOT_TRACK is set; the Compose stack's when TRACKING_STRATEGY is
# logging.
export DO_NOT_TRACK=1
export TRACKING_STRATEGY=logging
# abctl runs with HOME=$LAB_HOME, which hides the Docker context in ~/.docker. Without DOCKER_HOST it
# looks only for /var/run/docker.sock, which Docker Desktop for Mac does not always create.
if [[ -z "${DOCKER_HOST:-}" ]]; then
  DOCKER_HOST="$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)"
  export DOCKER_HOST
fi

say() { printf '\n## %s\n' "$*"; }
stamp() { date -u '+%Y-%m-%d %H:%M:%S UTC'; }
# Airbyte's .env leaves about 20 variables of its Compose file unset, and Compose warns about each one on
# every command; those warnings are left out of the logs.
dc() { docker compose "$@" 2> >(grep -v 'variable is not set. Defaulting to a blank string' | sed "s|$HOME|~|g" >&2); }
# Image layer progress lines, left out of the logs.
layers() { grep -a -v -E '^ ?[0-9a-f]{12} ' || true; }
kc() { kubectl --kubeconfig "$KCFG" "$@"; }
# ab VERSION ARGS: run that abctl with the lab's HOME. Its spinner redraws one line with carriage returns
# and colour codes; neat keeps each message once.
ab() { local v="$1"; shift; printf '$ abctl %s   # %s\n' "$*" "$v"; HOME="$LAB_HOME" "work/bin/$v/abctl" "$@"; }
# The spinner prints its line again every second with the time so far, "Creating cluster (1m12s)"; neat keeps
# the last line of each run. The logs show your home directory as ~.
neat() {
  tr '\r' '\n' | H="$HOME" perl -CSD -ne '
    s/\e\[[0-9;?]*[A-Za-z]//g; s/^\s*[\x{2580}-\x{259F}]+\s*//; s/\s+$//; s/\Q$ENV{H}\E/~/g;
    next if /^$/;
    ($k = $_) =~ s/^\s+|\s*\((\d+h)?(\d+m)?\d+s\)$//g;
    print "$b\n" if defined $b && $k ne $pk;
    $b = $_; $pk = $k;
    END { print "$b\n" if defined $b }'
}
# run_ab VERSION ARGS: abctl, its output tidied, and its exit code.
run_ab() { local rc=0; ab "$@" > work/ab.out 2>&1 || rc=$?; neat < work/ab.out; echo "exit code: $rc"; return 0; }
http() { curl -s -o /dev/null -w '%{http_code}' "$1"; }
# The usage text abctl prints after a flag error, left out of the logs.
no_usage() { awk '/^Usage: / { skip = 1 } /^exit code:|INFO / { skip = 0 } !skip'; }
json() { python3 -I -c "import json,sys; d=json.load(sys.stdin); $1"; }
# hub IMAGE: the HTTP status Docker Hub gives for that tag. A HEAD request, which Docker Hub does not count
# as a pull: 200 is there, 404 no such tag, 401 no such repository (or not public).
hub() {
  local repo="${1%%:*}" tag="${1#*:}" t
  [[ "$repo" == */* ]] || repo="library/$repo"
  t=$(curl -s "https://auth.docker.io/token?service=registry.docker.io&scope=repository:$repo:pull" | json "print(d['token'])")
  curl -s -o /dev/null -w '%{http_code}' -I -H "Authorization: Bearer $t" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json' \
    "https://registry-1.docker.io/v2/$repo/manifests/$tag"
}

health() { curl -s -m 5 -u airbyte:password http://localhost:8000/api/v1/health || true; }
wait_health() {
  local start; start=$(date +%s)
  for _ in $(seq 1 120); do
    if health | grep -q '"available":true'; then echo "healthy after $(( $(date +%s) - start )) s: $(health)"; return 0; fi
    sleep 5
  done
  echo "not healthy after $(( $(date +%s) - start )) s: $(health)"; return 1
}

# An access token for the API of an abctl installation, from the client id and secret abctl generated.
token() {
  local id secret
  id=$(HOME="$LAB_HOME" "work/bin/$NEW/abctl" local credentials 2>/dev/null | neat | awk '/Client-Id:/ {print $2}')
  secret=$(HOME="$LAB_HOME" "work/bin/$NEW/abctl" local credentials 2>/dev/null | neat | awk '/Client-Secret:/ {print $2}')
  curl -s -X POST http://localhost:8000/api/v1/applications/token -H 'Content-Type: application/json' \
    -d "{\"client_id\":\"$id\",\"client_secret\":\"$secret\"}" | json "print(d['access_token'])"
}
# The workspaces, from the public API (on 2.6.0 the internal /api/v1/workspaces/list answers 403 to an
# application token), else from the internal API.
workspaces() {
  local t out; t=$(token 2>/dev/null || true)
  out=$(curl -s http://localhost:8000/api/public/v1/workspaces -H "Authorization: Bearer $t" \
    | json "print('\n'.join(w['name'] + '  ' + w['workspaceId'] for w in d['data']))" 2>/dev/null) \
    || out=$(curl -s -X POST http://localhost:8000/api/v1/workspaces/list -H "Authorization: Bearer $t" -H 'Content-Type: application/json' -d '{}' \
    | json "print('\n'.join(w['name'] + '  ' + w['workspaceId'] for w in d['workspaces']))" 2>/dev/null) \
    || out="(no answer from the API)"
  echo "$out"
}
# abctl local credentials, with the password and the client secret left out of the logs.
creds() { ab "$NEW" local credentials "$@" 2>&1 | neat | sed -E 's/(Password|Client-Secret): .*/\1: <left out>/' | grep -v -E 'Telemetry|Provider:|Kubeconfig:|Context:|Using Kubernetes'; }

# watch_install VERSION ARGS: abctl in the background. After SNAP minutes (default 8), if it is still
# running, print the pods, the warning events, the events of the pods that are not running and the Helm
# releases. If it is still running after WATCH minutes, stop it with an interrupt, as Ctrl-C would.
watch_install() {
  local v="$1" start pid snapped=""; start=$(date +%s)
  ( rc=0; ab "$@" > work/install.out 2>&1 || rc=$?; echo "exit code: $rc" >> work/install.out ) &
  pid=$!
  for _ in $(seq 1 $(( WATCH * 6 ))); do
    kill -0 "$pid" 2>/dev/null || break
    if [[ -z "$snapped" && $(( $(date +%s) - start )) -ge $(( ${SNAP:-8} * 60 )) ]]; then
      snapped=1
      say "still running after ${SNAP:-8} minutes: the pods, the warning events and the Helm releases"
      pods; warnings 14; releases
      for p in $(kc -n "$NS" get pods --no-headers 2>/dev/null | awk '$3 != "Running" && $3 != "Completed" {print $1}'); do
        say "events of $p"; events "$p"
      done
    fi
    sleep 10
  done
  if kill -0 "$pid" 2>/dev/null; then
    pkill -INT -f "work/bin/$v/abctl" 2>/dev/null || true
    for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    pkill -KILL -f "work/bin/$v/abctl" 2>/dev/null || true
    echo "abctl stopped with an interrupt after $(( $(date +%s) - start )) s"
  else
    echo "abctl finished after $(( $(date +%s) - start )) s"
  fi
  wait "$pid" 2>/dev/null || true
  say "what abctl printed"
  neat < work/install.out
}
# bootloader_log POD: what the bootloader did, without the per-connector lines.
bootloader_log() { kc -n "$NS" logs "$1" 2>&1 | sed -E 's/\x1b\[[0-9;]*m//g' | grep -a -E 'ERROR|Exception|Bootloader|bootloader|[Mm]igrat|Version changes applied' | grep -v -E 'SupportStateUpdater|ApplyDefinitionsHelper\(apply(Source|Destination)Definition' | cut -c1-500 | tail -n "${2:-15}" || true; }
# db_version: the versions the Airbyte database records, one row per bootloader run.
db_version() { kc -n "$NS" exec airbyte-db-0 -- psql -U airbyte -d db-airbyte -At -c "select key, value from airbyte_metadata where key like '%init_db' or key = 'airbyte_version' order by key" 2>&1 || true; }
# events POD: the events of one pod.
events() { kc -n "$NS" describe pod "$1" 2>/dev/null | sed -n '/^Events:/,$p' | cut -c1-1000 | tail -n "${2:-6}" || true; }
pods() { kc -n "$NS" get pods -o wide 2>&1 | awk '{print $1, $2, $3, $4, $5}' | column -t || true; }
warnings() { kc -n "$NS" get events --field-selector type=Warning --sort-by=.lastTimestamp -o custom-columns='OBJECT:.involvedObject.name,REASON:.reason,COUNT:.count,MESSAGE:.message' 2>&1 | cut -c1-1000 | tail -n "${1:-25}" || true; }
# Helm 3 lists pending releases with -a; Helm 4 lists every release and has no -a.
releases() { helm --kubeconfig "$KCFG" list -A -a 2>/dev/null || helm --kubeconfig "$KCFG" list -A 2>&1 || true; }
images_of() { kc -n "$NS" get pods -o jsonpath='{range .items[*]}{range .spec.containers[*]}{.image}{"\n"}{end}{end}' 2>/dev/null | sort -u || true; }

case "${1:-}" in

fetch)
  mkdir -p work/dl work/bin work/compose "$LAB_HOME"
  os=$(uname -s | tr '[:upper:]' '[:lower:]')
  arch=$(uname -m); case "$arch" in x86_64 | amd64) arch=amd64 ;; aarch64 | arm64) arch=arm64 ;; esac
  say "the downloads, $(stamp)"
  for v in "$NEW" "$OLD"; do
    say "abctl $v for $os-$arch"
    f="abctl-$v-$os-$arch.tar.gz"; sums="abctl_${v#v}_checksums.txt"
    curl -fsSL -o "work/dl/$f" "https://github.com/airbytehq/abctl/releases/download/$v/$f"
    curl -fsSL -o "work/dl/$sums" "https://github.com/airbytehq/abctl/releases/download/$v/$sums"
    (cd work/dl && grep " $f\$" "$sums" | shasum -a 256 -c -)
    mkdir -p "work/bin/$v" && tar -xzf "work/dl/$f" -C "work/bin/$v" --strip-components=1
    HOME="$LAB_HOME" "work/bin/$v/abctl" version | neat
  done
  say "run-ab-platform.sh at airbytehq/airbyte $SCRIPT_COMMIT"
  curl -fsSL -o work/run-ab-platform.sh "$RAW/airbytehq/airbyte/$SCRIPT_COMMIT/run-ab-platform.sh"
  grep -n -E '^VERSION=|^base_github_url=|^all_files=' work/run-ab-platform.sh
  # The files the script's Download function fetches, from the URL it pins.
  base=$(sed -n -E 's/^base_github_url="(.*)"$/\1/p' work/run-ab-platform.sh)
  for f in docker-compose.yaml docker-compose.debug.yaml .env .env.dev flags.yml temporal/dynamicconfig/development.yaml; do
    mkdir -p "work/compose/$(dirname "$f")"
    curl -fsSL -o "work/compose/$f" "$base$f"
    printf '%-42s %s\n' "$f" "$(shasum -a 256 "work/compose/$f" | cut -c1-16)"
  done
  grep -n '^VERSION=' work/compose/.env
  ;;

docs)
  say "the Docker Compose files on $(stamp), HTTP status"
  for u in \
    airbytehq/airbyte/master/run-ab-platform.sh \
    airbytehq/airbyte/master/docker-compose.yaml \
    airbytehq/airbyte-platform/main/docker-compose.yaml \
    airbytehq/airbyte-platform/v0.63.13/docker-compose.yaml \
    airbytehq/airbyte-platform/v0.63.19/docker-compose.yaml \
    airbytehq/airbyte-platform/v0.63.20/docker-compose.yaml \
    airbytehq/airbyte-platform/v0.64.0/docker-compose.yaml \
    airbytehq/airbyte-platform/v1.0.0/docker-compose.yaml \
    "airbytehq/airbyte-platform/v$NEWEST/docker-compose.yaml"; do
    printf '%s  %s\n' "$(http "$RAW/$u")" "$u"
  done
  say "the last run-ab-platform.sh: the version it pins and the warning it prints"
  grep -n -E 'Pinning|pinned here|^base_github_url=' work/run-ab-platform.sh
  grep -n -E 'Deprecated Warning|have both been deprecated|oss-quickstart' work/run-ab-platform.sh
  say "Airbyte docs: Migrating from Docker Compose"
  curl -fsSL "$RAW/airbytehq/airbyte/master/docs/platform/deploying-airbyte/migrating-from-docker-compose.md" | grep -E 'no longer supported|--migrate' || true
  say "Airbyte docs: Troubleshooting abctl, the error headings"
  curl -fsSL "$RAW/airbytehq/airbyte/master/docs/platform/deploying-airbyte/troubleshoot-deploy.md" | grep -E '^### ' || true
  say "Airbyte docs: the MinIO note for versions before 2.3"
  curl -fsSL "$RAW/airbytehq/airbyte/master/docusaurus/static/_minio_image_pre_2_3_abctl.md" | grep -E 'no longer available|airbyte/minio|Keep the image tag' || true
  say "Docker Hub on $(stamp): the MinIO and kubectl images of the old charts, and the Compose images at $NEWEST"
  for i in minio/minio:RELEASE.2023-11-20T22-40-07Z airbyte/minio:RELEASE.2023-11-20T22-40-07Z bitnami/kubectl:1.28.9 bitnamilegacy/kubectl:1.28.9; do
    printf '%s  %s\n' "$(hub "$i")" "$i"
  done
  for s in init bootloader db worker server webapp temporal cron connector-builder-server proxy; do
    printf '%s  %s\n' "$(hub "airbyte/$s:$NEWEST")" "airbyte/$s:$NEWEST"
  done
  say "the newest chart in each Helm repository (abctl v0.24.0 reads the first, v0.30.4 the second)"
  for r in https://airbytehq.github.io/helm-charts https://airbytehq.github.io/charts; do
    printf '%s: ' "$r"
    helm show chart --repo "$r" airbyte 2>&1 | grep -E '^(appVersion|version):' | tr '\n' ' '; echo
  done
  say "what each abctl resolves when no --chart-version is given, and the MinIO image of the chart"
  for v in "$NEW" "$OLD"; do
    ab "$v" images manifest 2>&1 | neat | grep -E 'abctl|minio|airbyte/(server|bootloader):|^\s*ERROR' || true
  done
  ab "$OLD" images manifest --chart-version "$OLD_CHART" 2>&1 | neat | grep -E 'abctl|minio|kubectl|airbyte/(server|bootloader):' || true
  say "the images in the values of each chart this lab installs"
  for c in "helm-charts $OLD_CHART" "helm-charts $BRIDGE_CHART" "charts $NEWEST"; do
    set -- $c
    printf '%s %s: ' "$1" "$2"
    helm show values --repo "https://airbytehq.github.io/$1" --version "$2" airbyte 2>/dev/null \
      | grep -E -A3 'repository: (minio/minio|airbyte/minio|bitnami/kubectl)$' | grep -E 'repository:|tag:' | sed -E 's/^ +//' | tr '\n' ' '; echo
  done
  ;;

compose-up)
  say "Docker Compose and the stack, $(stamp)"
  docker compose version
  dc config --images | sort
  dc config 2>/dev/null | grep -m1 -E 'TRACKING_STRATEGY' || true
  say "docker compose up -d"
  start=$(date +%s)
  dc up -d 2>&1 | neat | layers
  wait_health || true
  say "the containers"
  dc ps -a --format 'table {{.Name}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
  say "the workspace, renamed so that a migration can be checked"
  ws=$(curl -s -u airbyte:password -X POST http://localhost:8000/api/v1/workspaces/list -H 'Content-Type: application/json' -d '{}' | json "print(d['workspaces'][0]['workspaceId'])")
  curl -s -u airbyte:password -X POST http://localhost:8000/api/v1/workspaces/update_name -H 'Content-Type: application/json' \
    -d "{\"workspaceId\":\"$ws\",\"name\":\"compose-lab\"}" | json "print(d['name'], d['workspaceId'])"
  echo "elapsed: $(( $(date +%s) - start )) s"
  ;;

compose-newer)
  say "VERSION=$NEWEST in the Compose files of 0.63.13, $(stamp)"
  VERSION="$NEWEST" dc config --images | sort
  say "VERSION=$NEWEST docker compose pull"
  rc=0; VERSION="$NEWEST" dc pull > work/pull.out 2>&1 || rc=$?
  neat < work/pull.out | layers
  echo "exit code: $rc"
  say "the stack after the failed pull"
  dc ps --format 'table {{.Name}}\t{{.Image}}\t{{.Status}}'
  health; echo
  ;;

port-in-use)
  say "port 8000 on the host, $(stamp)"
  docker ps --filter publish=8000 --format '{{.Names}}  {{.Ports}}'
  for v in "$NEW" "$OLD"; do
    say "abctl $v, with the Compose stack running"
    run_ab "$v" local install --no-browser
  done
  say "no kind cluster was created"
  docker ps -a --filter name=airbyte-abctl --format '{{.Names}}' | grep . || echo "(none)"
  ;;

flags)
  say "--migrate, $(stamp)"
  for v in "$NEW" "$OLD"; do HOME="$LAB_HOME" "work/bin/$v/abctl" local install --help 2>&1 | grep -i -E 'migrate' | sed "s/^/$v: /" || echo "$v: no --migrate in local install --help"; done
  run_ab "$NEW" local install --migrate | no_usage
  say "a --values file that does not exist"
  for v in "$NEW" "$OLD"; do run_ab "$v" local install --values ./values-typo.yaml | no_usage; done
  say "an IP address for --host (v0.24.0 checks it before it creates a cluster; v0.30.4 after)"
  run_ab "$OLD" local install --host 192.168.1.20 --no-browser
  say "Docker not reachable"
  for v in "$NEW" "$OLD"; do DOCKER_HOST=unix:///tmp/no-docker-here.sock run_ab "$v" local install --no-browser; done
  docker ps -a --filter name=airbyte-abctl --format '{{.Names}}' | grep . || echo "(no kind cluster was created)"
  ;;

compose-down)
  say "docker compose down, $(stamp)"
  dc down 2>&1 | neat
  say "the volumes stay"
  docker volume ls --format '{{.Name}}' | grep -E '^airbyte_' || true
  say "port 8000"
  docker ps --filter publish=8000 --format '{{.Names}}' | grep . || echo "(free)"
  ;;

old-install)
  say "abctl $OLD local install --migrate --chart-version $OLD_CHART, $(stamp)"
  WATCH="${WATCH_OLD:-65}" watch_install "$OLD" local install --migrate --chart-version "$OLD_CHART" --no-browser
  say "after abctl stopped"
  pods; releases
  ;;

old-fix)
  say "what old-install left, $(stamp): the pods and the messages of the image pull failures"
  pods; releases
  kc -n "$NS" get events --field-selector type=Warning,reason=Failed -o custom-columns='MESSAGE:.message' --no-headers 2>/dev/null \
    | grep 'Failed to pull image' | sort -u || true
  say "abctl $OLD local install --chart-version $OLD_CHART --values values-minio.yaml, $(stamp)"
  watch_install "$OLD" local install --chart-version "$OLD_CHART" --values values-minio.yaml --no-browser
  say "the images of the MinIO pod and of the pod sweeper"
  images_of | grep -E 'minio|kubectl' || true
  ;;

old-fix-2)
  # Airbyte's steps for an existing installation: point the MinIO StatefulSet at the new image and delete
  # the stuck pods before abctl runs again. The StatefulSet of the 1.3 chart is a pre-install hook, so a
  # Helm upgrade does not change it. The pod sweeper needs the same kind of override (values-old-charts.yaml).
  say "the MinIO StatefulSet of the failed install, $(stamp)"
  kc -n "$NS" get statefulset airbyte-minio -o jsonpath='{.metadata.annotations.helm\.sh/hook}  {.spec.template.spec.containers[0].image}{"\n"}'
  say "kubectl set image, then delete the stuck pods"
  kc -n "$NS" set image statefulset/airbyte-minio airbyte-minio=airbyte/minio:RELEASE.2023-11-20T22-40-07Z
  kc -n "$NS" delete pod airbyte-minio-0
  kc -n "$NS" delete pod airbyte-minio-create-bucket --ignore-not-found
  say "abctl $OLD local install --chart-version $OLD_CHART --values values-old-charts.yaml, $(stamp)"
  WATCH="${WATCH_INSTALL:-30}" watch_install "$OLD" local install --chart-version "$OLD_CHART" --values values-old-charts.yaml --no-browser
  say "the result"
  pods; releases
  images_of | grep -E 'minio|kubectl|server' || true
  curl -s http://localhost:8000/api/v1/health; echo
  say "the workspace from the Compose database"
  workspaces
  ;;

upgrade)
  say "abctl $NEW local install on top of the $OLD installation (chart $OLD_CHART), $(stamp)"
  WATCH="${WATCH_INSTALL:-30}" watch_install "$NEW" local install --no-browser
  say "the result"
  pods; releases; warnings 15
  say "the bootloader of the new chart, and the version the database records"
  bootloader_log airbyte-abctl-bootloader
  db_version
  ;;

upgrade-bridge)
  # Airbyte's chart V2 page: versions before 1.6.0 first go to 1.6 on chart V1. Here that step comes after
  # the failed upgrade, as it does for a reader who tried the V2 upgrade first.
  say "what upgrade left, $(stamp): the releases, the bootloader of chart $NEWEST and the database"
  releases
  bootloader_log airbyte-abctl-bootloader 6
  db_version
  say "abctl $NEW local install --chart-version $BRIDGE_CHART --values values-minio.yaml, $(stamp)"
  WATCH="${WATCH_INSTALL:-30}" watch_install "$NEW" local install --chart-version "$BRIDGE_CHART" --values values-minio.yaml --no-browser
  say "the result"
  pods; releases
  say "the bootloader of chart $BRIDGE_CHART, and the version the database records"
  bootloader_log airbyte-abctl-airbyte-bootloader
  db_version
  ;;

upgrade-fix)
  # abctl's own advice for a Helm error: uninstall without --persisted, which keeps ~/.airbyte/abctl/data,
  # then install again. The new release is installed, not patched.
  say "abctl $NEW local uninstall, $(stamp)"
  run_ab "$NEW" local uninstall
  say "what stays on disk"
  ls "$LAB_HOME/.airbyte/abctl/data"
  say "abctl $NEW local install"
  WATCH="${WATCH_INSTALL:-30}" watch_install "$NEW" local install --no-browser
  say "the result"
  pods; releases
  images_of | grep -E 'minio|airbyte/(db|server):' || true
  run_ab "$NEW" local status
  curl -s http://localhost:8000/api/v1/health; echo
  db_version
  say "the workspace from the Compose database"
  workspaces
  ;;

fresh)
  say "what upgrade-fix left, $(stamp): the workspace from the Compose database, and the login email"
  workspaces
  creds
  creds --email lab@example.com
  say "abctl $NEW local uninstall --persisted, $(stamp)"
  run_ab "$NEW" local uninstall --persisted
  rm -rf "$LAB_HOME/.airbyte/abctl"
  say "abctl $NEW local install"
  WATCH="${WATCH_INSTALL:-30}" watch_install "$NEW" local install --no-browser
  say "the result"
  pods; releases
  run_ab "$NEW" local status
  curl -s http://localhost:8000/api/v1/health; echo
  say "an IP address for --host, on the existing cluster"
  run_ab "$NEW" local install --host 192.168.1.20 --no-browser
  ;;

confirm)
  # The commands as the runbook gives them. HOME is the lab's, so ~ is ./work/home, and abctl is v0.30.4.
  export HOME="$LAB_HOME" PATH="$PWD/work/bin/$NEW:$PATH"
  show() { printf '\n$ %s\n' "$1"; bash -c "$1" 2>&1 | neat | cut -c1-300 | head -n "${2:-25}" || true; }
  say "the commands of the runbook's Confirm the diagnosis section, $(stamp)"
  show "abctl version"
  show "abctl local status"
  show "docker ps --filter publish=8000 --format '{{.Names}}  {{.Image}}  {{.Ports}}'"
  show "kubectl --kubeconfig ~/.airbyte/abctl/abctl.kubeconfig -n airbyte-abctl get pods"
  show "kubectl --kubeconfig ~/.airbyte/abctl/abctl.kubeconfig -n airbyte-abctl get events --field-selector type=Warning --sort-by=.lastTimestamp | tail -5"
  show "kubectl --kubeconfig ~/.airbyte/abctl/abctl.kubeconfig -n airbyte-abctl get pods -o jsonpath='{range .items[*]}{.spec.containers[*].image}{\"\\n\"}{end}' | sort -u"
  show "helm --kubeconfig ~/.airbyte/abctl/abctl.kubeconfig list -A"
  show "ls ~/.airbyte/abctl/data"
  ;;

old-timeout)
  # The install of old-install, without --migrate, left to run until abctl's Helm timeout ends it. The
  # 60 minutes of Helm's wait for the pods start when the bootloader hook has finished, about a minute
  # after the chart install starts, so give it 75.
  say "abctl $NEW local uninstall --persisted, $(stamp)"
  run_ab "$NEW" local uninstall --persisted
  rm -rf "$LAB_HOME/.airbyte/abctl"
  say "abctl $OLD local install --chart-version $OLD_CHART, $(stamp)"
  WATCH="${WATCH_TIMEOUT:-75}" watch_install "$OLD" local install --chart-version "$OLD_CHART" --no-browser
  say "after abctl stopped"
  pods; releases
  ;;

capture)
  s="${2:?step name}"
  n=$(tr ' ' '\n' <<<"$STEPS" | grep -n -x -- "$s" | cut -d: -f1)
  [[ -n "$n" ]] || { echo "unknown step $s"; exit 1; }
  mkdir -p logs
  f="logs/$(printf '%02d' "$n")-$s.txt"
  echo "== $f $(date -u +%H:%M:%S)"
  "$0" "$s" > "$f" 2>&1 || true
  ;;

all)
  for s in $STEPS; do "$0" capture "$s"; done
  "$0" down > /dev/null 2>&1 || true
  ;;

down)
  [[ -x "work/bin/$NEW/abctl" ]] && HOME="$LAB_HOME" "work/bin/$NEW/abctl" local uninstall --persisted 2>&1 | neat || true
  dc down -v --remove-orphans 2>&1 | neat || true
  rm -rf "$LAB_HOME" work/ab.out work/install.out work/pull.out
  ;;

*)
  sed -n '2,32p' "$0"; exit 1 ;;
esac
