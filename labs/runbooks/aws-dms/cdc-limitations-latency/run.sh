#!/usr/bin/env bash
# Lab: AWS DMS change data capture (CDC) limitations and latency, by source engine.
# Sources: Amazon RDS for PostgreSQL 18.7 and RDS for MySQL 8.4.13, both db.t4g.micro. Target: Amazon S3, CSV.
# Replication instance: dms.t3.small with AWS DMS engine 3.6.1. `up` creates every AWS resource and `down`
# deletes them; the two database clients run in Docker (docker-compose.yml).
#
# Set before running (README.md has an example):
#   RB_VPC      a VPC whose subnets reach the internet (the runs used a default VPC)
#   RB_SUBNETS  three subnet ids of that VPC, separated by spaces
#   RB_BUCKET   an S3 bucket for the target; the lab writes under s3://$RB_BUCKET/$RB_PREFIX/
#   RB_PROFILE  optional: the AWS CLI profile to pass to every aws command; RB_REGION (default ap-south-1)
# Optional: RB_AZ (an Availability Zone for the three instances), RB_PREFIX (default dms-test-rb), RB_S3_ROLE
# (default dms-s3-target-role), RB_TAG (default Purpose=dms-test), RB_SECRETS (default
# ~/.config/runbook-aws-dms/secrets.env, created by `up`).
# The account needs the DMS service roles dms-vpc-role and dms-cloudwatch-logs-role, and RB_S3_ROLE.
#
#   ./run.sh up                security group, subnet groups, parameter groups, the two RDS instances with
#                              automated backups off, the replication instance; waits until all are available
#   ./run.sh endpoints         the PostgreSQL, MySQL and S3 endpoints, and a connection test of each
#   ./run.sh seed              the tables of the cases on both sources
#   ./run.sh mysql-binlog-off  the MySQL task, started while binary logging is off
#   ./run.sh mysql-binlog-on   automated backups on, binary log retention set, the task started again
#   ./run.sh pg-start          the PostgreSQL task: full load, then CDC
#   ./run.sh pg-cases          no primary key, a primary key update, partitions, TRUNCATE, a 100,000 character value
#   ./run.sh pg-fix            REPLICA IDENTITY FULL, a reload, then a primary key and a reload
#   ./run.sh mysql-cases       ON DELETE and ON UPDATE CASCADE, a trigger instead of the cascade, generated
#                              columns, a 100,000 character value, a primary key update
#   ./run.sh pg-lob            LobMaxSize 32 to 256 KB on the PostgreSQL task, an update, then a reload of the table
#   ./run.sh mysql-lob         the same on the MySQL task
#   ./run.sh latency           one insert a second on both sources for 8 minutes, with one transaction on each
#                              held open for 4 minutes; the S3 files, CDCLatencySource and CDCLatencyTarget
#   ./run.sh latency-fast      the same load after CdcMaxBatchInterval 60 to 10 on the S3 endpoint
#   ./run.sh latency-poll      the same load on MySQL after EventsPollInterval 5 to 1 on the MySQL endpoint
#   ./run.sh pg-ddl-fix        the PostgreSQL task with HandleSourceTableTruncated and HandleSourceTableDropped off and
#                              the partitioned parent excluded, reloaded; then TRUNCATE of two tables
#   ./run.sh mysql-settings    binlog_row_image MINIMAL, binlog_format STATEMENT, binary log transaction compression
#   ./run.sh swap              the PostgreSQL task against an S3 endpoint that holds an hour of changes, and 1.2 GB
#                              of inserts: does the task stop reading from the source
#   ./run.sh confirm           the commands of the runbook's "Confirm the diagnosis" section
#   ./run.sh metrics           CDCLatencySource and CDCLatencyTarget of both tasks, per minute, for the whole run
#   ./run.sh down              delete everything the lab created, empty its S3 prefix, list what is left
#   ./run.sh capture STEP      run one step and write its output, masked, to logs/NN-STEP.txt
#   ./run.sh all               every step in this order, each captured
#   ./run.sh scan              count the lines in this folder that still hold a value masking should remove
#   ./run.sh remask [FILE...]  run the logs (default: all of logs/) through mask() again, after a change to mask()
#   ./run.sh tasklog TASK [SINCE_MS] [REGEX]   the task log, masked (SINCE_MS: epoch milliseconds)
#   ./run.sh ticks SINCE [UNTIL]  the per-file report of the latency steps for that window, masked (ISO times)
#
# mask() replaces the account id, this machine's address, the bucket name, ARNs, resource ids, host names
# and IP addresses with <account-id>, <client-ip>, <bucket>, <arn>, <id> and <ip> in every captured log.
set -euo pipefail
cd "$(dirname "$0")"
SELF=$PWD/run.sh

RB_REGION=${RB_REGION:-ap-south-1}
RB_PREFIX=${RB_PREFIX:-dms-test-rb}
RB_S3_ROLE=${RB_S3_ROLE:-dms-s3-target-role}
RB_TAG=${RB_TAG:-Purpose=dms-test}
RB_AZ=${RB_AZ:-}
RB_SECRETS=${RB_SECRETS:-$HOME/.config/runbook-aws-dms/secrets.env}
export RB_CLIENT_ENV="$(dirname "$RB_SECRETS")/client.env"
TAGK=${RB_TAG%%=*} TAGV=${RB_TAG#*=}

PG_VERSION=18.7 MYSQL_VERSION=8.4.13 DMS_VERSION=3.6.1
MASTER=rbadmin
SG_NAME=$RB_PREFIX-sg DBSUBNET=$RB_PREFIX-subnets DMSSUBNET=$RB_PREFIX-dms-subnets
PGPARAMS=$RB_PREFIX-pg18 MYPARAMS=$RB_PREFIX-mysql84
PGDB=$RB_PREFIX-pg MYDB=$RB_PREFIX-mysql RI=$RB_PREFIX-ri
EP_PG=$RB_PREFIX-pg-src EP_MY=$RB_PREFIX-mysql-src EP_S3=$RB_PREFIX-s3-tgt
T_PG=$RB_PREFIX-pg-task T_MY=$RB_PREFIX-mysql-task
STEPS="up endpoints seed mysql-binlog-off mysql-binlog-on pg-start pg-cases pg-fix mysql-cases pg-lob mysql-lob latency latency-fast latency-poll pg-ddl-fix mysql-settings swap confirm metrics down"

SCR=$(mktemp -d "${TMPDIR:-/tmp}/rb-dms.XXXXXX"); chmod 700 "$SCR"; trap 'rm -rf "$SCR"' EXIT

# ---------------------------------------------------------------- helpers
aws() { TZ=UTC command aws ${RB_PROFILE:+--profile "$RB_PROFILE"} --region "$RB_REGION" --no-cli-pager "$@"; }   # times in UTC
exists() { "$@" >/dev/null 2>&1; }
need() { local v; for v in "$@"; do [[ -n ${!v:-} ]] || { echo "set $v (see the top of run.sh)"; exit 1; }; done; }
stamp() { date -u '+%F %T UTC'; }
say() { echo; echo "=== $(stamp) $*"; }
now_iso() { date -u '+%Y-%m-%dT%H:%M:%S+00:00'; }
lower() { tr '[:upper:]' '[:lower:]' <<<"$1"; }
ms() { python3 -I -c 'import time; print(int(time.time() * 1000))'; }

read -r -d '' MASK_PL <<'PL' || true
BEGIN { $| = 1; %r = (RB_M_ACCT => "<account-id>", RB_M_IP => "<client-ip>", RB_BUCKET => "<bucket>") }
for my $k (keys %r) { my $v = $ENV{$k} // ""; s/\Q$v\E/$r{$k}/g if length $v }
s/arn:aws[\w-]*:[^\s"',)\]]+/<arn>/g;
s/\b(sg|sgr|subnet|vpc|vpce|eni|igw|rtb|acl)-[0-9a-f]{8,17}\b/$1-<id>/g;
s/\.[a-z0-9]{10,14}\.([a-z]{2}-[a-z]+-\d)\.rds\.amazonaws\.com/.<id>.$1.rds.amazonaws.com/g;
s/(?<![A-Za-z0-9])(i?)[a-z0-9]{16}_\d{8}_[0-9a-f]{8}_[0-9a-f]{4}_[0-9a-f]{4}_[0-9a-f]{4}_[0-9a-f]{12}(?![0-9a-f])/$1<slot>/g;
s/(?<![0-9a-f])[0-9a-f]{8}[-_][0-9a-f]{4}[-_][0-9a-f]{4}[-_][0-9a-f]{4}[-_][0-9a-f]{12}(?![0-9a-f])/<uuid>/gi;
s/(?<![A-Za-z0-9])[A-Z0-9]{26}(?![A-Za-z0-9])/<id>/g;
s/(?<![A-Za-z0-9])(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{26}(?![A-Za-z0-9])/<id>/g;
s/\b(?:\d{1,3}\.){3}\d{1,3}\b/<ip>/g;
s/\bip-\d{1,3}-\d{1,3}-\d{1,3}-\d{1,3}\b/ip-<ip>/g;
s/(Log file encryption base ")[^"]*"/$1<hidden>"/g;
PL
mask() { perl -pe "$MASK_PL"; }
mask_env() { RB_M_ACCT=$(aws sts get-caller-identity --query Account --output text); RB_M_IP=$(curl -s -m 8 https://checkip.amazonaws.com | tr -d '\n'); export RB_M_ACCT RB_M_IP RB_BUCKET; }

secrets() {   # a random master password in a private file outside the repository
  [[ -f $RB_SECRETS ]] && return
  mkdir -p "$(dirname "$RB_SECRETS")"; chmod 700 "$(dirname "$RB_SECRETS")"
  ( umask 077; python3 -I -c 'import secrets, string; print("DBPASS=" + "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(24)))' > "$RB_SECRETS" )
}
request() {   # request <file> <json>: a request body with the password filled in, readable only by you
  ( set -a; . "$RB_SECRETS"; set +a; RB_TEMPLATE=$2 python3 -I -c '
import json, os, sys
body = os.environ["RB_TEMPLATE"].replace("__DBPASS__", os.environ["DBPASS"]); json.loads(body)
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w") as f: f.write(body)' "$SCR/$1" )
}
client_env() {
  ( set -a; . "$RB_SECRETS"; set +a; umask 077
    printf 'PGPASSWORD=%s\nPGUSER=%s\nPGDATABASE=appdb\nPGSSLMODE=require\nPGCONNECT_TIMEOUT=10\nMYSQL_PWD=%s\n' "$DBPASS" "$MASTER" "$DBPASS" > "$RB_CLIENT_ENV" )
}
compose() { docker compose -f docker-compose.yml "$@"; }
clients() { [[ -f $RB_CLIENT_ENV ]] || client_env; compose up -d --quiet-pull >/dev/null 2>&1 || compose up -d; }

host_of() { aws rds describe-db-instances --db-instance-identifier "$1" --query 'DBInstances[0].Endpoint.Address' --output text; }
hosts() { PGHOST=$(host_of "$PGDB"); MYHOST=$(host_of "$MYDB"); clients; }
pgsql() { compose exec -T pg psql -h "$PGHOST" -X -a -v ON_ERROR_STOP=0 "$@"; }      # SQL on stdin, echoed with results
pgval() { compose exec -T pg psql -h "$PGHOST" -X -At -c "$1"; }
mysql_() { compose exec -T mysql mysql -h "$MYHOST" -u "$MASTER" --ssl-mode=REQUIRED --force -vv -t appdb "$@"; }
myval() { compose exec -T mysql mysql -h "$MYHOST" -u "$MASTER" --ssl-mode=REQUIRED -N -B appdb -e "$1"; }

sg_id() { aws ec2 describe-security-groups --filters "Name=group-name,Values=$SG_NAME" "Name=vpc-id,Values=$RB_VPC" --query 'SecurityGroups[0].GroupId' --output text; }
ri_arn() { aws dms describe-replication-instances --filters "Name=replication-instance-id,Values=$RI" --query 'ReplicationInstances[0].ReplicationInstanceArn' --output text; }
ep_arn() { aws dms describe-endpoints --filters "Name=endpoint-id,Values=$1" --query 'Endpoints[0].EndpointArn' --output text; }
task_arn() { aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$1" --without-settings --query 'ReplicationTasks[0].ReplicationTaskArn' --output text; }
task_status() { aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$1" --without-settings --query 'ReplicationTasks[0].Status' --output text; }
task_line() { aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$1" --without-settings \
  --query 'ReplicationTasks[0].[Status,StopReason,ReplicationTaskStats.FullLoadProgressPercent,ReplicationTaskStats.TablesLoaded,ReplicationTaskStats.TablesErrored]' --output text | tr '\t' ' '; }
task_detail() { aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$1" --without-settings \
  --query 'ReplicationTasks[0].{Status:Status,StopReason:StopReason,LastFailureMessage:LastFailureMessage,FullLoadProgressPercent:ReplicationTaskStats.FullLoadProgressPercent,TablesLoaded:ReplicationTaskStats.TablesLoaded,TablesErrored:ReplicationTaskStats.TablesErrored}' --output yaml; }

task_create() {   # task_create <task> <source endpoint> <table mappings file>: full load and CDC into the S3 endpoint
  aws dms create-replication-task --replication-task-identifier "$1" --source-endpoint-arn "$(ep_arn "$2")" --target-endpoint-arn "$(ep_arn "$EP_S3")" \
    --replication-instance-arn "$(ri_arn)" --migration-type full-load-and-cdc --table-mappings "file://$3" --replication-task-settings file://task-settings.json \
    --tags "Key=$TAGK,Value=$TAGV" --query 'ReplicationTask.[ReplicationTaskIdentifier,MigrationType,Status]' --output text
  aws dms wait replication-task-ready --filters "Name=replication-task-id,Values=$1"
}
task_start() { aws dms start-replication-task --replication-task-arn "$(task_arn "$1")" --start-replication-task-type "$2" --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text; }
task_wait() {     # task_wait <task> <status regex> [max seconds]: prints the status line each time it changes
  local t=$1 want=$2 max=${3:-900} start=$SECONDS line last=""
  while :; do
    line=$(task_line "$t")
    [[ $line != "$last" ]] && echo "$(stamp) $t: $line" && last=$line
    [[ ${line%% *} =~ ^($want)$ ]] && return 0
    (( SECONDS - start > max )) && { echo "$(stamp) not $want after ${max} s"; return 0; }
    sleep 10
  done
}
task_stop() {
  [[ $(task_status "$1") == stopped ]] && { echo "$(stamp) $1 is stopped already"; return 0; }
  aws dms stop-replication-task --replication-task-arn "$(task_arn "$1")" --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text; task_wait "$1" stopped 600
}
ep_modify() {     # ep_modify <endpoint> <aws dms modify-endpoint arguments>: retried while DMS still counts a task as running
  local ep=$1 i done=no; shift
  for i in 1 2 3 4 5 6 7 8 9; do
    aws dms modify-endpoint --endpoint-arn "$(ep_arn "$ep")" "$@" 2>"$SCR/err" && { done=yes; break; }
    echo "$(stamp) $(cat "$SCR/err" | tr -d '\n'), retrying in 20 s"; sleep 20
  done
  [[ $done == yes ]] || return 1
  # DMS tests a changed endpoint by itself, and a task does not start until that test has succeeded
  local st=testing
  for i in $(seq 1 30); do
    st=$(aws dms describe-connections --filters "Name=endpoint-arn,Values=$(ep_arn "$ep")" --query 'Connections[0].Status' --output text)
    [[ $st != testing ]] && break; sleep 10
  done
  echo "$(stamp) connection test of $ep after the change: $st"
}
load_wait() {     # load_wait <task>: until no table is waiting for or in its full load (15 minutes at most)
  local t=$1 start=$SECONDS st
  sleep 30   # a task that was started again still shows its old status for a few seconds
  task_wait "$t" 'running|stopped|failed' 600
  while (( SECONDS - start < 900 )); do
    st=$(aws dms describe-table-statistics --replication-task-arn "$(task_arn "$t")" --query 'TableStatistics[].TableState' --output text 2>/dev/null || true)
    [[ -n $st && $st != None ]] && ! grep -qE 'Before load|Full load|being reloaded' <<<"$st" && break
    [[ $(task_status "$t") =~ ^(stopped|failed)$ ]] && break
    sleep 15
  done
  echo "$(stamp) $t: $(task_line "$t")"
}
stats() {         # stats <task>: what the task counted per table
  echo "table | state | full load rows | inserts | updates | deletes | DDLs"
  aws dms describe-table-statistics --replication-task-arn "$(task_arn "$1")" \
    --query 'TableStatistics[].[SchemaName,TableName,TableState,FullLoadRows,Inserts,Updates,Deletes,Ddls]' --output text \
    | sort -t$'\t' -k2,2 | awk -F'\t' '{ printf "%s.%s | %s | %s | %s | %s | %s | %s\n", $1, $2, $3, $4, $5, $6, $7, $8 }'
}
tlog() {          # tlog <task> <since, epoch ms> [regex]: task log lines, "HH:MM:SS message"
  local id; id=$(task_arn "$1"); id=${id##*:}
  aws logs filter-log-events --log-group-name "dms-tasks-$RI" --log-stream-names "dms-task-$id" --start-time "$2" --query 'events[].[timestamp,message]' --output json \
    | python3 -I -c 'import json, sys, datetime
for ts, m in json.load(sys.stdin) or []:
    print(datetime.datetime.fromtimestamp(ts / 1000, datetime.timezone.utc).strftime("%H:%M:%S"), m.rstrip())' \
    | { if [[ -n ${3:-} ]]; then grep -E -- "$3" || true; else cat; fi; }
}
s3ls() {          # s3ls <path under the prefix> [since] [until]: objects written in that window, oldest first
  aws s3api list-objects-v2 --bucket "$RB_BUCKET" --prefix "$RB_PREFIX/$1" --query 'Contents[].[LastModified,Key,Size]' --output text \
    | { grep -v '^None$' || true; } | sort | awk -v s="${2:-}" -v u="${3:-}" '$1 >= s && (u == "" || $1 < u)'
}
short() { awk '{ if (length($0) > 200) printf "%s...[%d characters in this row]\n", substr($0, 1, 100), length($0); else print }'; }
s3cat() {         # s3cat <path under the prefix> [since]: each object, then its rows (long rows shortened)
  local lm key size
  s3ls "$@" | while read -r lm key size; do
    echo "-- ${key#"$RB_PREFIX"/}  ($size bytes, written $lm)"
    aws s3 cp "s3://$RB_BUCKET/$key" - | short
  done
}
settings_with() { # settings_with <python expression on s>: task-settings.json changed, as a string
  python3 -I -c "import json, sys; s = json.load(open('task-settings.json')); $1; print(json.dumps(s))"
}
in_sync() {       # waits until the MySQL instance has applied its parameter group (a change in progress blocks the next one)
  local i; for i in $(seq 1 40); do
    [[ $(aws rds describe-db-instances --db-instance-identifier "$MYDB" --query 'DBInstances[0].DBParameterGroups[0].ParameterApplyStatus' --output text) == in-sync ]] && return 0; sleep 15
  done
}
mysql_param() {   # mysql_param <name> <value>: set in the parameter group, then wait until new sessions see it
  in_sync
  aws rds modify-db-parameter-group --db-parameter-group-name "$MYPARAMS" --parameters "ParameterName=$1,ParameterValue=$2,ApplyMethod=immediate" --output text
  local i v
  for i in $(seq 1 40); do v=$(myval "SELECT @@GLOBAL.$1"); [[ $(lower "$v") == $(lower "$2") ]] && break; sleep 15; done
  echo "$(stamp) @@GLOBAL.$1 = $v"
  in_sync
}

# ---------------------------------------------------------------- steps
instance() {      # instance <id> <engine> <version> <parameter group> <security group>
  request "$1.json" "{\"DBInstanceIdentifier\":\"$1\",\"Engine\":\"$2\",\"EngineVersion\":\"$3\",\"DBInstanceClass\":\"db.t4g.micro\",\"AllocatedStorage\":20,\"StorageType\":\"gp3\",\"MultiAZ\":false,${RB_AZ:+\"AvailabilityZone\":\"$RB_AZ\",}\"PubliclyAccessible\":true,\"AutoMinorVersionUpgrade\":false,\"EnablePerformanceInsights\":false,\"MonitoringInterval\":0,\"DeletionProtection\":false,\"BackupRetentionPeriod\":0,\"DBParameterGroupName\":\"$4\",\"VpcSecurityGroupIds\":[\"$5\"],\"DBSubnetGroupName\":\"$DBSUBNET\",\"DBName\":\"appdb\",\"MasterUsername\":\"$MASTER\",\"MasterUserPassword\":\"__DBPASS__\",\"Tags\":[{\"Key\":\"$TAGK\",\"Value\":\"$TAGV\"}]}"
  aws rds create-db-instance --cli-input-json "file://$SCR/$1.json" --query 'DBInstance.[DBInstanceIdentifier,Engine,EngineVersion,DBInstanceClass,BackupRetentionPeriod,DBInstanceStatus]' --output text
  rm -f "$SCR/$1.json"
}
show() {
  aws rds describe-db-instances --query "DBInstances[?starts_with(DBInstanceIdentifier,'$RB_PREFIX')].[DBInstanceIdentifier,Engine,EngineVersion,DBInstanceClass,AllocatedStorage,StorageType,AvailabilityZone,BackupRetentionPeriod,DBParameterGroups[0].DBParameterGroupName,DBInstanceStatus]" --output text
  aws dms describe-replication-instances --filters "Name=replication-instance-id,Values=$RI" --query 'ReplicationInstances[].[ReplicationInstanceIdentifier,ReplicationInstanceClass,EngineVersion,AllocatedStorage,AvailabilityZone,PubliclyAccessible,ReplicationInstanceStatus]' --output text
}

up() {
  need RB_VPC RB_SUBNETS RB_BUCKET; secrets
  local ip sg port
  ip=$(curl -s -m 8 https://checkip.amazonaws.com | tr -d '\n'); [[ -n $ip ]] || { echo "could not find this machine's address"; exit 1; }
  say "Security group $SG_NAME: ports 5432 and 3306 from this machine's address (/32) and from members of the group, which is how the replication instance reaches the databases"
  sg=$(sg_id)
  if [[ -z $sg || $sg == None ]]; then
    sg=$(aws ec2 create-security-group --group-name "$SG_NAME" --description "AWS DMS lab: RDS sources and the replication instance" --vpc-id "$RB_VPC" \
      --tag-specifications "ResourceType=security-group,Tags=[{Key=$TAGK,Value=$TAGV}]" --query GroupId --output text)
    echo "$sg"
    for port in 5432 3306; do
      aws ec2 authorize-security-group-ingress --group-id "$sg" --ip-permissions "IpProtocol=tcp,FromPort=$port,ToPort=$port,IpRanges=[{CidrIp=$ip/32}],UserIdGroupPairs=[{GroupId=$sg}]" \
        --query 'SecurityGroupRules[].[IpProtocol,FromPort,ToPort,CidrIpv4,ReferencedGroupInfo.GroupId]' --output text
    done
  else
    echo "$sg exists from an earlier run of this step; its inbound rules:"
    aws ec2 describe-security-group-rules --filters "Name=group-id,Values=$sg" --query 'SecurityGroupRules[?!IsEgress].[IpProtocol,FromPort,ToPort,CidrIpv4,ReferencedGroupInfo.GroupId]' --output text
  fi
  say "DB subnet group, and the parameter groups: logical replication on for PostgreSQL, engine defaults for MySQL"
  exists aws rds describe-db-subnet-groups --db-subnet-group-name "$DBSUBNET" && echo "$DBSUBNET exists" || \
    aws rds create-db-subnet-group --db-subnet-group-name "$DBSUBNET" --db-subnet-group-description "AWS DMS lab" --subnet-ids $RB_SUBNETS --tags "Key=$TAGK,Value=$TAGV" --query 'DBSubnetGroup.[DBSubnetGroupName,SubnetGroupStatus]' --output text
  exists aws rds describe-db-parameter-groups --db-parameter-group-name "$PGPARAMS" && echo "$PGPARAMS exists" || \
    aws rds create-db-parameter-group --db-parameter-group-name "$PGPARAMS" --db-parameter-group-family postgres18 --description "AWS DMS lab: logical replication on" --tags "Key=$TAGK,Value=$TAGV" --query 'DBParameterGroup.[DBParameterGroupName,DBParameterGroupFamily]' --output text
  aws rds modify-db-parameter-group --db-parameter-group-name "$PGPARAMS" --parameters 'ParameterName=rds.logical_replication,ParameterValue=1,ApplyMethod=pending-reboot' --output text
  exists aws rds describe-db-parameter-groups --db-parameter-group-name "$MYPARAMS" && echo "$MYPARAMS exists" || \
    aws rds create-db-parameter-group --db-parameter-group-name "$MYPARAMS" --db-parameter-group-family mysql8.4 --description "AWS DMS lab: engine defaults" --tags "Key=$TAGK,Value=$TAGV" --query 'DBParameterGroup.[DBParameterGroupName,DBParameterGroupFamily]' --output text
  # lets the master user create the trigger of mysql-cases once binary logging is on (MySQL error 1419 otherwise)
  aws rds modify-db-parameter-group --db-parameter-group-name "$MYPARAMS" --parameters 'ParameterName=log_bin_trust_function_creators,ParameterValue=1,ApplyMethod=immediate' --output text
  aws rds describe-db-parameters --db-parameter-group-name "$PGPARAMS" --source user --query 'Parameters[].[ParameterName,ParameterValue,ApplyMethod]' --output text
  aws rds describe-db-parameters --db-parameter-group-name "$MYPARAMS" --source user --query 'Parameters[].[ParameterName,ParameterValue,ApplyMethod]' --output text
  say "RDS instances, automated backups off${RB_AZ:+, in $RB_AZ}"
  exists aws rds describe-db-instances --db-instance-identifier "$PGDB" && echo "$PGDB exists" || instance "$PGDB" postgres "$PG_VERSION" "$PGPARAMS" "$sg"
  exists aws rds describe-db-instances --db-instance-identifier "$MYDB" && echo "$MYDB exists" || instance "$MYDB" mysql "$MYSQL_VERSION" "$MYPARAMS" "$sg"
  say "Replication subnet group and replication instance"
  [[ $(aws dms describe-replication-subnet-groups --filters "Name=replication-subnet-group-id,Values=$DMSSUBNET" --query 'length(ReplicationSubnetGroups)' --output text) != 0 ]] && echo "$DMSSUBNET exists" || \
    aws dms create-replication-subnet-group --replication-subnet-group-identifier "$DMSSUBNET" --replication-subnet-group-description "AWS DMS lab" --subnet-ids $RB_SUBNETS --tags "Key=$TAGK,Value=$TAGV" --query 'ReplicationSubnetGroup.[ReplicationSubnetGroupIdentifier,SubnetGroupStatus]' --output text
  exists aws dms describe-replication-instances --filters "Name=replication-instance-id,Values=$RI" && echo "$RI exists" || \
    aws dms create-replication-instance --replication-instance-identifier "$RI" --replication-instance-class dms.t3.small --allocated-storage 50 --engine-version "$DMS_VERSION" \
      --no-multi-az ${RB_AZ:+--availability-zone "$RB_AZ"} --publicly-accessible --no-auto-minor-version-upgrade --vpc-security-group-ids "$sg" \
      --replication-subnet-group-identifier "$DMSSUBNET" --tags "Key=$TAGK,Value=$TAGV" \
      --query 'ReplicationInstance.[ReplicationInstanceIdentifier,ReplicationInstanceClass,EngineVersion,ReplicationInstanceStatus]' --output text
  say "Waiting until the three instances are available"
  aws rds wait db-instance-available --db-instance-identifier "$PGDB"
  aws rds wait db-instance-available --db-instance-identifier "$MYDB"
  aws dms wait replication-instance-available --filters "Name=replication-instance-id,Values=$RI"
  say "Available"
  show
}

endpoints() {
  need RB_BUCKET; hosts
  local acct ri ep i
  acct=$(aws sts get-caller-identity --query Account --output text)
  say "Source endpoints. PostgreSQL with SslMode require (RDS for PostgreSQL 18 forces TLS). MySQL with SslMode none: AWS DMS refuses require for MySQL and wants verify-ca with an imported certificate"
  request ep-pg.json "{\"EndpointIdentifier\":\"$EP_PG\",\"EndpointType\":\"source\",\"EngineName\":\"postgres\",\"SslMode\":\"require\",\"PostgreSQLSettings\":{\"ServerName\":\"$PGHOST\",\"Port\":5432,\"DatabaseName\":\"appdb\",\"Username\":\"$MASTER\",\"Password\":\"__DBPASS__\"},\"Tags\":[{\"Key\":\"$TAGK\",\"Value\":\"$TAGV\"}]}"
  aws dms create-endpoint --cli-input-json "file://$SCR/ep-pg.json" --query 'Endpoint.[EndpointIdentifier,EndpointType,EngineName,SslMode,Status]' --output text
  request ep-my.json "{\"EndpointIdentifier\":\"$EP_MY\",\"EndpointType\":\"source\",\"EngineName\":\"mysql\",\"SslMode\":\"none\",\"MySQLSettings\":{\"ServerName\":\"$MYHOST\",\"Port\":3306,\"Username\":\"$MASTER\",\"Password\":\"__DBPASS__\"},\"Tags\":[{\"Key\":\"$TAGK\",\"Value\":\"$TAGV\"}]}"
  aws dms create-endpoint --cli-input-json "file://$SCR/ep-my.json" --query 'Endpoint.[EndpointIdentifier,EndpointType,EngineName,SslMode,Status]' --output text
  rm -f "$SCR"/ep-*.json
  say "S3 target endpoint: CSV with column names, the operation on full load rows too, a commit_ts column, CdcMaxBatchInterval and CdcMinFileSize at their defaults"
  aws dms create-endpoint --endpoint-identifier "$EP_S3" --endpoint-type target --engine-name s3 --tags "Key=$TAGK,Value=$TAGV" \
    --s3-settings "{\"ServiceAccessRoleArn\":\"arn:aws:iam::$acct:role/$RB_S3_ROLE\",\"BucketName\":\"$RB_BUCKET\",\"BucketFolder\":\"$RB_PREFIX\",\"DataFormat\":\"csv\",\"AddColumnName\":true,\"IncludeOpForFullLoad\":true,\"TimestampColumnName\":\"commit_ts\",\"CdcMaxBatchInterval\":60,\"CdcMinFileSize\":32000}" \
    --query 'Endpoint.[EndpointIdentifier,EndpointType,EngineName,Status]' --output text
  aws dms describe-endpoints --filters "Name=endpoint-id,Values=$EP_S3" --query 'Endpoints[0].S3Settings.{BucketFolder:BucketFolder,DataFormat:DataFormat,AddColumnName:AddColumnName,TimestampColumnName:TimestampColumnName,CdcMaxBatchInterval:CdcMaxBatchInterval,CdcMinFileSize:CdcMinFileSize}' --output yaml
  say "Connection tests from the replication instance"
  ri=$(ri_arn)
  for ep in "$EP_PG" "$EP_MY" "$EP_S3"; do aws dms test-connection --replication-instance-arn "$ri" --endpoint-arn "$(ep_arn "$ep")" --query 'Connection.[EndpointIdentifier,Status]' --output text; done
  for i in $(seq 1 30); do
    [[ $(aws dms describe-connections --filters "Name=replication-instance-arn,Values=$ri" --query "length(Connections[?Status=='testing'])" --output text) == 0 ]] && break; sleep 10
  done
  aws dms describe-connections --filters "Name=replication-instance-arn,Values=$ri" --query 'Connections[].[EndpointIdentifier,Status,LastFailureMessage]' --output text
}

seed() {
  hosts
  say "PostgreSQL: schema lab, the tables of the cases"
  pgsql <<'SQL'
DROP SCHEMA IF EXISTS lab CASCADE;
CREATE SCHEMA lab;
CREATE TABLE lab.orders (id int PRIMARY KEY, status text NOT NULL);
INSERT INTO lab.orders VALUES (1, 'new'), (2, 'new'), (3, 'new');
CREATE TABLE lab.events_nopk (id int, status text);
INSERT INTO lab.events_nopk VALUES (1, 'new'), (2, 'new');
CREATE TABLE lab.measures (id int, day date, v int, PRIMARY KEY (id, day)) PARTITION BY RANGE (day);
CREATE TABLE lab.measures_2026_11 PARTITION OF lab.measures FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE lab.measures_2026_12 PARTITION OF lab.measures FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
INSERT INTO lab.measures VALUES (1, '2026-11-15', 10), (2, '2026-12-15', 20);
CREATE TABLE lab.scratch (id int PRIMARY KEY, v text);
INSERT INTO lab.scratch VALUES (1, 'a'), (2, 'b');
CREATE TABLE lab.docs (id int PRIMARY KEY, body text);
INSERT INTO lab.docs VALUES (1, repeat('a', 100));
CREATE TABLE lab.ticks (id bigserial PRIMARY KEY, src_ts timestamptz NOT NULL DEFAULT clock_timestamp(), note text);
CREATE TABLE lab.big (id int PRIMARY KEY, body text);
CREATE PROCEDURE lab.trickle(n int, tag text) LANGUAGE plpgsql AS $$
BEGIN
  FOR i IN 1..n LOOP
    INSERT INTO lab.ticks (note) VALUES (tag);
    COMMIT;
    PERFORM pg_sleep(1);
  END LOOP;
END $$;
SELECT name, setting FROM pg_settings WHERE name IN ('server_version', 'wal_level', 'rds.logical_replication', 'max_replication_slots', 'logical_decoding_work_mem') ORDER BY name;
SQL
  say "MySQL: database appdb, the tables of the cases"
  mysql_ <<'SQL'
CREATE TABLE orders (id int PRIMARY KEY, status varchar(20) NOT NULL);
INSERT INTO orders VALUES (1, 'new'), (2, 'new'), (3, 'new');
CREATE TABLE parent (id int PRIMARY KEY, name varchar(20));
CREATE TABLE child (id int PRIMARY KEY, parent_id int NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES parent (id) ON DELETE CASCADE ON UPDATE CASCADE);
INSERT INTO parent VALUES (1, 'p1'), (2, 'p2');
INSERT INTO child VALUES (11, 1), (12, 1), (21, 2);
CREATE TABLE parent_trg (id int PRIMARY KEY, name varchar(20));
CREATE TABLE child_trg (id int PRIMARY KEY, parent_id int NOT NULL, FOREIGN KEY (parent_id) REFERENCES parent_trg (id));
CREATE TRIGGER parent_trg_delete BEFORE DELETE ON parent_trg FOR EACH ROW DELETE FROM child_trg WHERE parent_id = OLD.id;
INSERT INTO parent_trg VALUES (1, 'p1'), (2, 'p2');
INSERT INTO child_trg VALUES (11, 1), (12, 1), (21, 2);
CREATE TABLE gen (id int PRIMARY KEY, a int, b int, v int AS (a + b) VIRTUAL, s int AS (a * b) STORED);
INSERT INTO gen (id, a, b) VALUES (1, 2, 3);
CREATE TABLE docs (id int PRIMARY KEY, body longtext);
INSERT INTO docs VALUES (1, REPEAT('a', 100));
CREATE TABLE ticks (id bigint AUTO_INCREMENT PRIMARY KEY, src_ts datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), note varchar(20));
DELIMITER //
CREATE PROCEDURE trickle(n int, tag varchar(20))
BEGIN
  DECLARE i int DEFAULT 0;
  WHILE i < n DO
    INSERT INTO ticks (note) VALUES (tag);
    DO SLEEP(1);
    SET i = i + 1;
  END WHILE;
END //
DELIMITER ;
SHOW VARIABLES WHERE Variable_name IN ('version', 'log_bin', 'binlog_format', 'binlog_row_image', 'binlog_checksum', 'binlog_transaction_compression', 'time_zone');
SQL
}

mysql_binlog_off() {
  hosts
  say "MySQL source: binary logging, and the instance's backup retention"
  mysql_ <<<"SHOW VARIABLES WHERE Variable_name IN ('log_bin', 'binlog_format', 'binlog_row_image');"
  aws rds describe-db-instances --db-instance-identifier "$MYDB" --query 'DBInstances[0].[DBInstanceIdentifier,BackupRetentionPeriod]' --output text
  say "Task $T_MY: full load and CDC from appdb into S3"
  task_create "$T_MY" "$EP_MY" table-mappings-mysql.json
  local t0; t0=$(ms)
  task_start "$T_MY" start-replication
  task_wait "$T_MY" 'stopped|failed' 600
  sleep 20
  say "The task"
  task_detail "$T_MY"
  stats "$T_MY"
  say "Errors, warnings and the subtask notification in the task log"
  tlog "$T_MY" "$t0" '\]E:|\]W:|notification'
}

mysql_binlog_on() {
  hosts
  say "Automated backups on, retention 1 day: RDS for MySQL turns on binary logging with them"
  aws rds modify-db-instance --db-instance-identifier "$MYDB" --backup-retention-period 1 --apply-immediately \
    --query 'DBInstance.[DBInstanceIdentifier,DBInstanceStatus,PendingModifiedValues.BackupRetentionPeriod]' --output text
  local start=$SECONDS s last="" t0
  while (( SECONDS - start < 1800 )); do
    s=$(aws rds describe-db-instances --db-instance-identifier "$MYDB" --query 'DBInstances[0].[DBInstanceStatus,BackupRetentionPeriod]' --output text | tr '\t' ' ')
    [[ $s != "$last" ]] && echo "$(stamp) $MYDB: $s" && last=$s
    (( SECONDS - start > 60 )) && [[ $s == "available 1" ]] && break
    sleep 15
  done
  mysql_ <<'SQL'
SHOW VARIABLES WHERE Variable_name IN ('log_bin', 'binlog_format', 'binlog_row_image', 'binlog_checksum');
CALL mysql.rds_set_configuration('binlog retention hours', 24);
CALL mysql.rds_show_configuration;
SHOW BINARY LOGS;
SQL
  say "The task started again, reload-target"
  t0=$(ms)
  task_start "$T_MY" reload-target
  load_wait "$T_MY"
  task_detail "$T_MY"
  stats "$T_MY"
  say "Errors and warnings in the task log"
  tlog "$T_MY" "$t0" '\]E:|\]W:'
}

pg_start() {
  hosts
  say "Task $T_PG: full load and CDC from schema lab into S3"
  task_create "$T_PG" "$EP_PG" table-mappings-pg.json
  local t0; t0=$(ms)
  task_start "$T_PG" start-replication
  load_wait "$T_PG"
  task_detail "$T_PG"
  stats "$T_PG"
  say "The replication slot and the DDL event trigger that the task created on the source"
  pgsql <<'SQL'
SELECT slot_name, plugin, slot_type, database, active, wal_status FROM pg_replication_slots;
SELECT evtname, evtevent, evtenabled FROM pg_event_trigger;
SQL
  say "S3 objects after the full load"
  s3cat lab/
  say "Errors, warnings and the plugin in the task log"
  tlog "$T_PG" "$t0" '\]E:|\]W:|test_decoding|pglogical|[Pp]lugin'
}

pg_cases() {
  hosts
  local since t0; since=$(now_iso); t0=$(ms)
  say "Changes on the PostgreSQL source"
  pgsql <<'SQL'
-- 1. A table without a primary key: one insert, one update, one delete
INSERT INTO lab.events_nopk VALUES (3, 'new');
UPDATE lab.events_nopk SET status = 'shipped' WHERE id = 1;
DELETE FROM lab.events_nopk WHERE id = 2;
-- 2. An update of a primary key, then an ordinary update
UPDATE lab.orders SET id = 10 WHERE id = 1;
UPDATE lab.orders SET status = 'paid' WHERE id = 2;
-- 3. TRUNCATE of an ordinary table
TRUNCATE lab.scratch;
-- 4. A value of 100,000 characters in a text column
INSERT INTO lab.docs VALUES (2, repeat('x', 100000));
SELECT id, length(body) AS characters FROM lab.docs ORDER BY id;
-- 5. A partitioned table: a row through the parent, a new partition and a row in it, then TRUNCATE,
--    DETACH and DROP of partitions
INSERT INTO lab.measures VALUES (3, '2026-12-20', 30);
CREATE TABLE lab.measures_2027_01 PARTITION OF lab.measures FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
INSERT INTO lab.measures VALUES (4, '2027-01-05', 40);
TRUNCATE lab.measures_2026_12;
ALTER TABLE lab.measures DETACH PARTITION lab.measures_2026_11;
DROP TABLE lab.measures_2026_11;
SELECT tableoid::regclass AS partition, * FROM lab.measures ORDER BY id;
SQL
  echo "$(stamp) waiting 100 s: the S3 endpoint writes a CDC file every 60 s"
  sleep 100
  say "What the task counted"
  stats "$T_PG"
  say "S3 objects written since the changes"
  s3cat lab/ "$since"
  say "Task log since the changes: errors, warnings, DDL and table changes"
  tlog "$T_PG" "$t0" '\]E:|\]W:|DDL|[Tt]runcate|suspend|[Pp]artition|measures'
}

pg_fix() {
  hosts
  local since t0
  say "S3 objects under lab/ after pg-cases"
  s3ls lab/ | awk '{ print $2, $3 " bytes, written " $1 }' | sed "s#^$RB_PREFIX/##"
  since=$(now_iso); t0=$(ms)
  say "1. Table without a primary key: REPLICA IDENTITY FULL, then an update and a delete"
  pgsql <<'SQL'
ALTER TABLE lab.events_nopk REPLICA IDENTITY FULL;
SELECT relname, relreplident FROM pg_class WHERE oid = 'lab.events_nopk'::regclass;
UPDATE lab.events_nopk SET status = 'shipped' WHERE id = 3;
DELETE FROM lab.events_nopk WHERE id = 1;
SQL
  sleep 100
  stats "$T_PG" | grep -E 'table \||events_nopk'
  s3cat lab/events_nopk/ "$since"
  tlog "$T_PG" "$t0" '\]E:|\]W:|events_nopk'
  say "2. The table reloaded with aws dms reload-tables, then an insert and a delete"
  since=$(now_iso); t0=$(ms)
  aws dms reload-tables --replication-task-arn "$(task_arn "$T_PG")" --tables-to-reload SchemaName=lab,TableName=events_nopk --reload-option data-reload --query ReplicationTaskArn --output text >/dev/null
  load_wait "$T_PG"
  pgsql <<'SQL'
INSERT INTO lab.events_nopk VALUES (4, 'new');
DELETE FROM lab.events_nopk WHERE id = 3;
SQL
  sleep 100
  stats "$T_PG" | grep -E 'table \||events_nopk'
  s3cat lab/events_nopk/ "$since"
  tlog "$T_PG" "$t0" '\]E:|\]W:|events_nopk'
  say "3. A primary key added, the table reloaded, then an update and a delete"
  since=$(now_iso); t0=$(ms)
  pgsql <<'SQL'
ALTER TABLE lab.events_nopk ADD PRIMARY KEY (id);
INSERT INTO lab.events_nopk VALUES (5, 'new');
SQL
  aws dms reload-tables --replication-task-arn "$(task_arn "$T_PG")" --tables-to-reload SchemaName=lab,TableName=events_nopk --reload-option data-reload --query ReplicationTaskArn --output text >/dev/null
  load_wait "$T_PG"
  pgsql <<'SQL'
UPDATE lab.events_nopk SET status = 'shipped' WHERE id = 5;
DELETE FROM lab.events_nopk WHERE id = 4;
SQL
  sleep 100
  stats "$T_PG" | grep -E 'table \||events_nopk'
  s3cat lab/events_nopk/ "$since"
  tlog "$T_PG" "$t0" '\]E:|\]W:|events_nopk'
}

pg_lob() {
  hosts
  local since t0
  say "Truncated value: LobMaxSize 32 to 256 (KB). The task is stopped, changed and resumed, then the row is updated"
  [[ $(task_status "$T_PG") == stopped ]] || task_stop "$T_PG"
  aws dms modify-replication-task --replication-task-arn "$(task_arn "$T_PG")" --replication-task-settings "$(settings_with 's["TargetMetadata"]["LobMaxSize"] = 256')" \
    --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text
  sleep 10; task_wait "$T_PG" stopped 300   # a task that has run goes back to stopped, not ready
  aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$T_PG" --query 'ReplicationTasks[0].ReplicationTaskSettings' --output text | python3 -I -c 'import json, sys; print("TargetMetadata:", json.dumps({k: v for k, v in json.load(sys.stdin)["TargetMetadata"].items() if "Lob" in k}))'
  since=$(now_iso); t0=$(ms)
  task_start "$T_PG" resume-processing
  task_wait "$T_PG" running 300
  pgsql <<<"UPDATE lab.docs SET body = repeat('y', 100000) WHERE id = 2;"
  sleep 100
  s3cat lab/docs/ "$since"
  tlog "$T_PG" "$t0" '\]E:|\]W:|docs'
  say "The table reloaded, so that its full load file is written again with the new LobMaxSize"
  since=$(now_iso)
  aws dms reload-tables --replication-task-arn "$(task_arn "$T_PG")" --tables-to-reload SchemaName=lab,TableName=docs --reload-option data-reload --query ReplicationTaskArn --output text >/dev/null
  load_wait "$T_PG"
  stats "$T_PG" | grep -E 'table \||docs'
  s3cat lab/docs/ "$since"
}

mysql_lob() {
  hosts
  local since t0
  say "Truncated value on MySQL: LobMaxSize 32 to 256 (KB) on the MySQL task, then the row is updated and the table reloaded"
  task_stop "$T_MY"
  aws dms modify-replication-task --replication-task-arn "$(task_arn "$T_MY")" --replication-task-settings "$(settings_with 's["TargetMetadata"]["LobMaxSize"] = 256')" \
    --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text
  sleep 10; task_wait "$T_MY" stopped 300
  since=$(now_iso); t0=$(ms)
  task_start "$T_MY" resume-processing
  task_wait "$T_MY" running 300
  mysql_ <<<"UPDATE docs SET body = REPEAT('y', 100000) WHERE id = 2; SELECT id, CHAR_LENGTH(body) AS characters FROM docs ORDER BY id;"
  sleep 100
  s3cat appdb/docs/ "$since"
  tlog "$T_MY" "$t0" '\]E:|\]W:|docs'
  since=$(now_iso)
  aws dms reload-tables --replication-task-arn "$(task_arn "$T_MY")" --tables-to-reload SchemaName=appdb,TableName=docs --reload-option data-reload --query ReplicationTaskArn --output text >/dev/null
  load_wait "$T_MY"
  stats "$T_MY" | grep -E 'table \||docs'
  s3cat appdb/docs/ "$since"
}

mysql_cases() {
  hosts
  local since t0 file pos; since=$(now_iso); t0=$(ms)
  read -r file pos _ < <(myval "SHOW BINARY LOG STATUS")
  say "Changes on the MySQL source"
  mysql_ <<'SQL'
-- 1. ON DELETE CASCADE and ON UPDATE CASCADE
SELECT * FROM child ORDER BY id;
DELETE FROM parent WHERE id = 1;
UPDATE parent SET id = 20 WHERE id = 2;
SELECT * FROM child ORDER BY id;
-- 2. The same delete through a BEFORE DELETE trigger instead of a cascade
DELETE FROM parent_trg WHERE id = 1;
SELECT * FROM child_trg ORDER BY id;
-- 3. Generated columns: v is VIRTUAL, s is STORED
INSERT INTO gen (id, a, b) VALUES (2, 3, 4);
UPDATE gen SET a = 10 WHERE id = 1;
SELECT * FROM gen ORDER BY id;
-- 4. A value of 100,000 characters in a LONGTEXT column
INSERT INTO docs VALUES (2, REPEAT('x', 100000));
SELECT id, CHAR_LENGTH(body) AS characters FROM docs ORDER BY id;
-- 5. An update of a primary key, then an ordinary update
UPDATE orders SET id = 10 WHERE id = 1;
UPDATE orders SET status = 'paid' WHERE id = 2;
SQL
  say "Row events MySQL wrote to the binary log for these changes ($file from position $pos)"
  myval "SHOW BINLOG EVENTS IN '$file' FROM $pos" | awk -F'\t' '$3 ~ /^(Table_map|Write_rows|Update_rows|Delete_rows)$/ { print $3 "\t" $6 }'
  echo "$(stamp) waiting 100 s for the next S3 file"
  sleep 100
  say "What the task counted"
  stats "$T_MY"
  say "S3 objects written since the changes"
  s3cat appdb/ "$since"
  say "Errors and warnings in the task log since the changes"
  tlog "$T_MY" "$t0" '\]E:|\]W:'
}

ticks_report() {  # ticks_report <since> [until]: each CDC file of the two ticks tables written in that window
  local d="$SCR/ticks" p lm key size
  mkdir -p "$d"; : > "$d/manifest"
  for p in lab/ticks/ appdb/ticks/; do
    while read -r lm key size; do
      [[ $key == */LOAD* || -z $key ]] && continue
      aws s3 cp "s3://$RB_BUCKET/$key" "$d/${p%%/*}-${key##*/}" --only-show-errors
      printf '%s\t%s\t%s\n' "${p%%/*}" "$lm" "$d/${p%%/*}-${key##*/}" >> "$d/manifest"
    done < <(s3ls "$p" "$1" "${2:-}")
  done
  python3 -I - "$d/manifest" <<'PY'
import csv, sys, datetime as dt
def t(s):
    s = s.replace("T", " ").replace("+00:00", "")
    for f in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S"):
        try: return dt.datetime.strptime(s, f)
        except ValueError: pass
    raise ValueError(s)
longs, n = [], {}
print("source  written   rows  first commit_ts  last commit_ts   s from first commit to file   from last commit")
for line in open(sys.argv[1]):
    src, lm, path = line.rstrip("\n").split("\t")
    rows = list(csv.DictReader(open(path, newline="")))
    if not rows: continue
    c = [t(r["commit_ts"]) for r in rows]
    w = t(lm)
    n[src] = n.get(src, 0) + len(rows)
    print(f"{src:6}  {lm[11:19]}  {len(rows):4}  {min(c):%H:%M:%S.%f}  {max(c):%H:%M:%S.%f}  {(w - min(c)).total_seconds():27.1f}  {(w - max(c)).total_seconds():15.1f}")
    longs += [(src, r["note"], r["src_ts"], r["commit_ts"], lm[11:19]) for r in rows if r["note"].startswith("long")]
print("rows per source:", n)
if longs:
    print("\nrows of the transaction held open: source, note, src_ts (insert time), commit_ts (from DMS), file written")
    for x in longs: print("  ".join(x))
PY
}
metrics_window() { # metrics_window <from> <to>: both metrics of both tasks per minute
  local t m rid
  for t in "$T_PG" "$T_MY"; do
    rid=$(task_arn "$t"); rid=${rid##*:}
    for m in CDCLatencySource CDCLatencyTarget; do
      aws cloudwatch get-metric-statistics --namespace AWS/DMS --metric-name "$m" --start-time "$1" --end-time "$2" --period 60 --statistics Average Maximum \
        --dimensions "Name=ReplicationInstanceIdentifier,Value=$RI" "Name=ReplicationTaskIdentifier,Value=$rid" --output json > "$SCR/$m.json"
    done
    echo "$t, seconds per minute:"
    python3 -I - "$SCR/CDCLatencySource.json" "$SCR/CDCLatencyTarget.json" <<'PY'
import json, sys
src = {d["Timestamp"]: d for d in json.load(open(sys.argv[1]))["Datapoints"]}
tgt = {d["Timestamp"]: d for d in json.load(open(sys.argv[2]))["Datapoints"]}
f = lambda d: f"{d['Average']:7.1f} {d['Maximum']:7.1f}" if d else "      -       -"
print("minute (UTC)        CDCLatencySource avg max   CDCLatencyTarget avg max")
for ts in sorted(set(src) | set(tgt)):
    print(f"{ts[:16].replace('T', ' ')}            {f(src.get(ts))}             {f(tgt.get(ts))}")
PY
  done
}
trickle() {       # trickle <seconds> <tag>: one insert a second on both sources, in the background
  compose exec -d pg psql -h "$PGHOST" -X -q -c "CALL lab.trickle($1, '$2')"
  compose exec -d mysql mysql -h "$MYHOST" -u "$MASTER" --ssl-mode=REQUIRED appdb -e "CALL trickle($1, '$2')"
}

latency() {
  hosts
  local start; start=$(now_iso)
  say "One insert a second on both sources for 8 minutes (tables lab.ticks and appdb.ticks)"
  trickle 480 trickle
  sleep 120
  say "A transaction held open for 4 minutes on each source: one insert at the start, one at the end, then COMMIT"
  compose exec -d pg psql -h "$PGHOST" -X -q -c "BEGIN; INSERT INTO lab.ticks (note) VALUES ('long-first'); SELECT pg_sleep(240); INSERT INTO lab.ticks (note) VALUES ('long-last'); COMMIT;"
  compose exec -d mysql mysql -h "$MYHOST" -u "$MASTER" --ssl-mode=REQUIRED appdb -e "START TRANSACTION; INSERT INTO ticks (note) VALUES ('long-first'); DO SLEEP(240); INSERT INTO ticks (note) VALUES ('long-last'); COMMIT;"
  sleep 150
  say "While it is open: the source sessions and the replication slot"
  pgsql <<'SQL'
SELECT pid, state, now() - xact_start AS open_for, left(query, 60) AS query FROM pg_stat_activity WHERE xact_start IS NOT NULL AND query LIKE '%long-first%';
SELECT slot_name, active, restart_lsn, confirmed_flush_lsn, pg_current_wal_lsn() FROM pg_replication_slots;
SQL
  mysql_ <<<"SELECT trx_id, trx_state, trx_started, TIMESTAMPDIFF(SECOND, trx_started, NOW()) AS open_s FROM information_schema.innodb_trx;"
  sleep 360
  echo "$(stamp) load done; waiting 90 s for the last S3 files"
  sleep 90
  say "The ticks rows in S3, per CDC file: when DMS wrote it, and how long after the last commit in it"
  ticks_report "$start"
  say "CDCLatencySource and CDCLatencyTarget during the load"
  sleep 120
  metrics_window "$start" "$(now_iso)"
  echo "$start" > "$(dirname "$RB_SECRETS")/latency-start"
}

latency_fast() {
  hosts
  say "CdcMaxBatchInterval 60 to 10 on the S3 endpoint: both tasks stopped, the endpoint changed, both resumed"
  task_stop "$T_PG"; task_stop "$T_MY"
  ep_modify "$EP_S3" --s3-settings '{"CdcMaxBatchInterval":10}' --query 'Endpoint.S3Settings.[CdcMaxBatchInterval,CdcMinFileSize]' --output text
  task_start "$T_PG" resume-processing; task_start "$T_MY" resume-processing
  task_wait "$T_PG" running 300; task_wait "$T_MY" running 300
  local start; start=$(now_iso)
  say "One insert a second on both sources for 6 minutes"
  trickle 360 fast
  sleep 450
  say "The ticks rows in S3, per CDC file"
  ticks_report "$start"
  sleep 120
  say "CDCLatencySource and CDCLatencyTarget during the load"
  metrics_window "$start" "$(now_iso)"
}

latency_poll() {
  hosts
  say "EventsPollInterval 5 to 1 on the MySQL source endpoint: the MySQL task stopped, the endpoint changed, the task resumed"
  task_stop "$T_MY"
  ep_modify "$EP_MY" --my-sql-settings '{"EventsPollInterval":1}' --query 'Endpoint.MySQLSettings.EventsPollInterval' --output text
  task_start "$T_MY" resume-processing; task_wait "$T_MY" running 300
  local start; start=$(now_iso)
  say "One insert a second on MySQL for 5 minutes"
  compose exec -d mysql mysql -h "$MYHOST" -u "$MASTER" --ssl-mode=REQUIRED appdb -e "CALL trickle(300, 'poll')"
  sleep 390
  say "The appdb.ticks rows in S3, per CDC file"
  ticks_report "$start"
  sleep 120
  say "CDCLatencySource and CDCLatencyTarget during the load"
  metrics_window "$start" "$(now_iso)"
}

pg_ddl_fix() {
  hosts
  local since t0
  say "The PostgreSQL task changed: TRUNCATE and DROP of a source table not applied to the target (ChangeProcessingDdlHandlingPolicy), and the partitioned parent lab.measures excluded from the table mapping"
  task_stop "$T_PG"
  aws dms modify-replication-task --replication-task-arn "$(task_arn "$T_PG")" --table-mappings file://table-mappings-pg-no-parent.json \
    --replication-task-settings "$(settings_with 's["TargetMetadata"]["LobMaxSize"] = 256; s["ChangeProcessingDdlHandlingPolicy"] = {"HandleSourceTableDropped": False, "HandleSourceTableTruncated": False, "HandleSourceTableAltered": True}')" \
    --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text
  sleep 10; task_wait "$T_PG" stopped 300
  aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$T_PG" --query 'ReplicationTasks[0].ReplicationTaskSettings' --output text \
    | python3 -I -c 'import json, sys; print("ChangeProcessingDdlHandlingPolicy:", json.dumps(json.load(sys.stdin)["ChangeProcessingDdlHandlingPolicy"]))'
  say "The task started again with reload-target, so that every table is loaded once more"
  t0=$(ms)
  task_start "$T_PG" reload-target
  load_wait "$T_PG"
  stats "$T_PG"
  say "S3 objects under lab/ after the reload"
  s3ls lab/ | awk '{ print $2, $3 " bytes, written " $1 }' | sed "s#^$RB_PREFIX/##"
  since=$(now_iso)
  say "A row in lab.scratch and a row through the partitioned parent, then TRUNCATE of both tables"
  pgsql <<'SQL'
INSERT INTO lab.scratch VALUES (3, 'c');
INSERT INTO lab.measures VALUES (5, '2027-01-10', 50);
SQL
  sleep 100
  s3cat lab/scratch/ "$since"; s3cat lab/measures_2027_01/ "$since"; s3cat lab/measures/ "$since"
  t0=$(ms)
  pgsql <<'SQL'
TRUNCATE lab.scratch;
TRUNCATE lab.measures_2027_01;
SQL
  sleep 100
  stats "$T_PG" | grep -E 'table \||scratch|measures'
  say "S3 objects under lab/scratch/ and lab/measures_2027_01/ after the TRUNCATEs"
  s3ls lab/scratch/ | awk '{ print $2, $3 " bytes, written " $1 }' | sed "s#^$RB_PREFIX/##"
  s3ls lab/measures_2027_01/ | awk '{ print $2, $3 " bytes, written " $1 }' | sed "s#^$RB_PREFIX/##"
  tlog "$T_PG" "$t0" '\]E:|\]W:|[Tt]runcat|scratch|measures'
}

mysql_settings() {
  hosts
  local since t0
  since=$(now_iso); t0=$(ms)
  say "1. An update of one column of appdb.ticks (id, src_ts, note) with binlog_row_image FULL, then binlog_row_image MINIMAL in the parameter group (the task keeps running) and the same update of another row"
  mysql_ <<<"SELECT @@GLOBAL.binlog_row_image; UPDATE ticks SET note = 'full' WHERE id = 2;"
  mysql_param binlog_row_image minimal
  mysql_ <<<"UPDATE ticks SET note = 'minimal' WHERE id = 1; SELECT * FROM ticks WHERE id IN (1, 2);"
  sleep 100
  s3cat appdb/ticks/ "$since"
  tlog "$T_MY" "$t0" '\]E:|\]W:'
  echo "$(stamp) the task: $(task_line "$T_MY")"
  mysql_param binlog_row_image full
  say "2. binlog_format STATEMENT in the parameter group"
  mysql_param binlog_format STATEMENT
  since=$(now_iso); t0=$(ms)
  mysql_ <<<"SELECT @@SESSION.binlog_format; UPDATE orders SET status = 'statement' WHERE id = 3; INSERT INTO orders VALUES (4, 'statement');"
  sleep 100
  stats "$T_MY" | grep -E 'table \||orders'
  s3cat appdb/orders/ "$since"
  tlog "$T_MY" "$t0" '\]E:|\]W:'
  echo "$(stamp) the task: $(task_line "$T_MY")"
  mysql_param binlog_format ROW
  say "3. Binary log transaction compression, set for one session"
  since=$(now_iso); t0=$(ms)
  mysql_ <<<"SET SESSION binlog_transaction_compression = ON; SELECT @@SESSION.binlog_transaction_compression; INSERT INTO orders VALUES (5, 'compressed'); UPDATE orders SET status = 'compressed' WHERE id = 3;"
  sleep 100
  stats "$T_MY" | grep -E 'table \||orders'
  s3cat appdb/orders/ "$since"
  tlog "$T_MY" "$t0" '\]E:|\]W:'
  echo "$(stamp) the task: $(task_line "$T_MY")"
  task_detail "$T_MY"
}

m_last() {        # m_last <task> <metric>: the newest one-minute maximum of a task metric in the last 5 minutes
  local rid; rid=$(task_arn "$1"); rid=${rid##*:}
  python3 -I -c 'import json, sys; d = json.load(sys.stdin)["Datapoints"]; print(max(d, key=lambda x: x["Timestamp"])["Maximum"] if d else "-")' < <(
    aws cloudwatch get-metric-statistics --namespace AWS/DMS --metric-name "$2" --start-time "$(python3 -I -c 'import datetime as d; print((d.datetime.now(d.timezone.utc) - d.timedelta(minutes=5)).isoformat(timespec="seconds"))')" \
      --end-time "$(now_iso)" --period 60 --statistics Maximum --dimensions "Name=ReplicationInstanceIdentifier,Value=$RI" "Name=ReplicationTaskIdentifier,Value=$rid" --output json)
}
swap_line() {     # status, rows of lab.big counted, and the task metrics of the sorter and the target
  echo "$(stamp) $(task_line "$T_PG") | lab.big inserts: $(aws dms describe-table-statistics --replication-task-arn "$(task_arn "$T_PG")" --filters Name=table-name,Values=big --query 'TableStatistics[0].Inserts' --output text)" \
    "| CDCChangesMemoryTarget $(m_last "$T_PG" CDCChangesMemoryTarget) CDCChangesDiskTarget $(m_last "$T_PG" CDCChangesDiskTarget) CDCLatencySource $(m_last "$T_PG" CDCLatencySource) CDCLatencyTarget $(m_last "$T_PG" CDCLatencyTarget)"
}
swap() {
  hosts
  local t0 i
  say "An S3 endpoint that holds changes: CdcMaxBatchInterval 3600 and CdcMinFileSize 2000000 (KB). Both tasks stopped, the endpoint changed, only the PostgreSQL task resumed"
  task_stop "$T_MY"; task_stop "$T_PG"
  ep_modify "$EP_S3" --s3-settings '{"CdcMaxBatchInterval":3600,"CdcMinFileSize":2000000}' --query 'Endpoint.S3Settings.[CdcMaxBatchInterval,CdcMinFileSize]' --output text
  task_start "$T_PG" resume-processing; task_wait "$T_PG" running 300
  t0=$(ms)
  say "1,200,000 rows of 1,000 characters into lab.big, in 12 transactions of 100,000"
  pgsql <<'SQL'
\timing on
SELECT format('INSERT INTO lab.big SELECT g, repeat(''x'', 1000) FROM generate_series(%s, %s) g', b * 100000 + 1, (b + 1) * 100000) FROM generate_series(0, 11) b \gexec
SELECT count(*), pg_size_pretty(pg_total_relation_size('lab.big')) FROM lab.big;
SELECT slot_name, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;
SQL
  say "The task while it reads the inserts: status, counts, task metrics, and SORTER lines in the task log (15 minutes at most)"
  for i in $(seq 1 30); do
    swap_line
    tlog "$T_PG" "$t0" 'SORTER|[Pp]aused|[Ss]wap|[Rr]esum' | tail -3
    tlog "$T_PG" "$t0" '[Pp]aused' | grep -q . && break
    sleep 30
  done
  say "All SORTER, swap and pause lines, errors and warnings since the inserts"
  tlog "$T_PG" "$t0" 'SORTER|[Pp]aused|[Ss]wap|[Rr]esum|\]E:|\]W:'
  say "The endpoint back to CdcMaxBatchInterval 60 and CdcMinFileSize 32000; the task stopped and resumed"
  task_stop "$T_PG"
  ep_modify "$EP_S3" --s3-settings '{"CdcMaxBatchInterval":60,"CdcMinFileSize":32000}' --query 'Endpoint.S3Settings.[CdcMaxBatchInterval,CdcMinFileSize]' --output text
  t0=$(ms)
  task_start "$T_PG" resume-processing; task_wait "$T_PG" running 300
  for i in $(seq 1 24); do
    swap_line
    [[ $(aws dms describe-table-statistics --replication-task-arn "$(task_arn "$T_PG")" --filters Name=table-name,Values=big --query 'TableStatistics[0].Inserts' --output text) -ge 1200000 ]] && break
    sleep 30
  done
  tlog "$T_PG" "$t0" 'SORTER|[Pp]aused|[Ss]wap|[Rr]esum|\]E:|\]W:'
  say "S3 objects of lab.big, and the WAL the slot holds"
  s3ls lab/big/ | awk '{ print $2, $3 " bytes, written " $1 }' | sed "s#^$RB_PREFIX/##"
  pgsql <<<"SELECT slot_name, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;"
}

confirm() {
  hosts
  local t arn rid
  say "The runbook's \"Confirm the diagnosis\" commands"
  for t in "$T_PG" "$T_MY"; do
    say "$t: status, stop reason, last failure"
    aws dms describe-replication-tasks --filters "Name=replication-task-id,Values=$t" --without-settings \
      --query 'ReplicationTasks[0].[Status,StopReason,LastFailureMessage]' --output text
    say "$t: what the task counted per table"
    arn=$(task_arn "$t")
    aws dms describe-table-statistics --replication-task-arn "$arn" \
      --query 'TableStatistics[].[SchemaName,TableName,TableState,Inserts,Updates,Deletes,Ddls]' --output table
    say "$t: task log lines that name a change DMS dropped, a column it removed or a value it cut"
    rid=${arn##*:}
    aws logs filter-log-events --log-group-name "dms-tasks-$RI" --log-stream-names "dms-task-$rid" --query 'events[].message' --output text \
      | tr '\t' '\n' | { grep -E "DELETE operation on table|was removed from table definition|was truncated|Truncation of a column|TARGET_APPLY.*Truncate/Delete|has been dropped|Binary Logging must|Unexpected log event|doesn't have Primary Key" || true; } \
      | sed -E 's/^[0-9T:-]+ //' | sort | uniq -c | sort -rn | cut -c1-260
  done
  say "PostgreSQL: tables without a primary key or unique index, their replica identity, and the columns AWS DMS treats as LOBs in them (public.audit_nopk is created for this check)"
  pgsql <<'SQL'
CREATE TABLE IF NOT EXISTS public.audit_nopk (id int, payload jsonb, note text);
SELECT c.oid::regclass AS table_name, c.relreplident,
       string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ') FILTER (WHERE format_type(a.atttypid, a.atttypmod) IN ('text', 'bytea', 'json', 'jsonb', 'xml')) AS lob_columns
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND (i.indisprimary OR i.indisunique))
GROUP BY c.oid, c.relreplident;
SELECT id, octet_length(body) AS bytes, length(body) AS characters FROM lab.docs ORDER BY id;
SQL
  say "MySQL: binary log settings, and foreign keys that cascade"
  mysql_ <<'SQL'
SHOW VARIABLES WHERE Variable_name IN ('log_bin', 'binlog_format', 'binlog_row_image', 'binlog_transaction_compression', 'binlog_row_value_options');
SELECT CONSTRAINT_NAME, TABLE_NAME, REFERENCED_TABLE_NAME, UPDATE_RULE, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = 'appdb' AND (UPDATE_RULE = 'CASCADE' OR DELETE_RULE = 'CASCADE');
SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = 'appdb' AND DATA_TYPE IN ('mediumtext', 'longtext', 'mediumblob', 'longblob', 'json');
SQL
  say "MySQL: events in the binary log that DMS does not read as rows (compressed transactions, statements); RDS starts a new file every 5 minutes, so all files are read"
  local f
  for f in $(myval "SHOW BINARY LOGS" | awk '{ print $1 }'); do
    myval "SHOW BINLOG EVENTS IN '$f'" | awk -F'\t' '$3 == "Transaction_payload" || ($3 == "Query" && $6 ~ /INSERT|UPDATE|DELETE/) { print $1 "\t" $3 "\t" substr($6, 1, 120) }'
  done
}

metrics() {
  local from; from=$(cat "$(dirname "$RB_SECRETS")/latency-start" 2>/dev/null || python3 -I -c 'import datetime as d; print((d.datetime.now(d.timezone.utc) - d.timedelta(hours=3)).isoformat(timespec="seconds"))')
  say "CDCLatencySource and CDCLatencyTarget from the start of the latency step to now"
  metrics_window "$from" "$(now_iso)"
}

down() {
  local t e sg i
  say "Tasks: stopped, then deleted"
  for t in $(aws dms describe-replication-tasks --without-settings --query "ReplicationTasks[?starts_with(ReplicationTaskIdentifier,'$RB_PREFIX')].ReplicationTaskIdentifier" --output text 2>/dev/null || true); do
    [[ $(task_status "$t") == running ]] && task_stop "$t"
    aws dms delete-replication-task --replication-task-arn "$(task_arn "$t")" --query 'ReplicationTask.[ReplicationTaskIdentifier,Status]' --output text
    aws dms wait replication-task-deleted --filters "Name=replication-task-id,Values=$t" 2>/dev/null || true
  done
  say "Endpoints"
  for e in $(aws dms describe-endpoints --query "Endpoints[?starts_with(EndpointIdentifier,'$RB_PREFIX')].EndpointArn" --output text); do
    aws dms delete-endpoint --endpoint-arn "$e" --query 'Endpoint.[EndpointIdentifier,Status]' --output text
  done
  say "Replication instance and RDS instances"
  i=$(ri_arn 2>/dev/null || true)
  [[ -n $i && $i != None ]] && aws dms delete-replication-instance --replication-instance-arn "$i" --query 'ReplicationInstance.[ReplicationInstanceIdentifier,ReplicationInstanceStatus]' --output text
  for i in "$PGDB" "$MYDB"; do
    aws rds delete-db-instance --db-instance-identifier "$i" --skip-final-snapshot --delete-automated-backups --query 'DBInstance.[DBInstanceIdentifier,DBInstanceStatus]' --output text 2>&1 || true
  done
  aws rds wait db-instance-deleted --db-instance-identifier "$PGDB" 2>/dev/null || true
  aws rds wait db-instance-deleted --db-instance-identifier "$MYDB" 2>/dev/null || true
  aws dms wait replication-instance-deleted --filters "Name=replication-instance-id,Values=$RI" 2>/dev/null || true
  echo "$(stamp) deleted"
  say "Subnet groups, parameter groups, the task log group, the security group"
  aws dms delete-replication-subnet-group --replication-subnet-group-identifier "$DMSSUBNET" && echo "$DMSSUBNET deleted"
  aws rds delete-db-subnet-group --db-subnet-group-name "$DBSUBNET" && echo "$DBSUBNET deleted"
  aws rds delete-db-parameter-group --db-parameter-group-name "$PGPARAMS" && echo "$PGPARAMS deleted"
  aws rds delete-db-parameter-group --db-parameter-group-name "$MYPARAMS" && echo "$MYPARAMS deleted"
  aws logs delete-log-group --log-group-name "dms-tasks-$RI" && echo "dms-tasks-$RI deleted"
  sg=$(sg_id); [[ -n $sg && $sg != None ]] && aws ec2 delete-security-group --group-id "$sg" --query 'Return' --output text && echo "$SG_NAME deleted"
  say "S3 objects of the lab"
  aws s3 rm "s3://$RB_BUCKET/$RB_PREFIX/" --recursive --only-show-errors && echo "s3://$RB_BUCKET/$RB_PREFIX/ emptied"
  compose down --remove-orphans >/dev/null 2>&1 || true
  rm -f "$RB_CLIENT_ENV"
  say "What is left (an empty line or 0 means nothing)"
  echo "RDS instances:          $(aws rds describe-db-instances --query "DBInstances[?starts_with(DBInstanceIdentifier,'$RB_PREFIX')].DBInstanceIdentifier" --output text)"
  echo "RDS snapshots:          $(aws rds describe-db-snapshots --query "DBSnapshots[?starts_with(DBInstanceIdentifier,'$RB_PREFIX')].DBSnapshotIdentifier" --output text)"
  echo "RDS automated backups:  $(aws rds describe-db-instance-automated-backups --query "DBInstanceAutomatedBackups[?starts_with(DBInstanceIdentifier,'$RB_PREFIX')].DBInstanceIdentifier" --output text)"
  echo "RDS parameter groups:   $(aws rds describe-db-parameter-groups --query "DBParameterGroups[?starts_with(DBParameterGroupName,'$RB_PREFIX')].DBParameterGroupName" --output text)"
  echo "RDS subnet groups:      $(aws rds describe-db-subnet-groups --query "DBSubnetGroups[?starts_with(DBSubnetGroupName,'$RB_PREFIX')].DBSubnetGroupName" --output text)"
  echo "DMS tasks:              $(aws dms describe-replication-tasks --without-settings --query "ReplicationTasks[?starts_with(ReplicationTaskIdentifier,'$RB_PREFIX')].ReplicationTaskIdentifier" --output text 2>/dev/null || true)"
  echo "DMS endpoints:          $(aws dms describe-endpoints --query "Endpoints[?starts_with(EndpointIdentifier,'$RB_PREFIX')].EndpointIdentifier" --output text)"
  echo "DMS instances:          $(aws dms describe-replication-instances --query "ReplicationInstances[?starts_with(ReplicationInstanceIdentifier,'$RB_PREFIX')].ReplicationInstanceIdentifier" --output text)"
  echo "DMS subnet groups:      $(aws dms describe-replication-subnet-groups --query "ReplicationSubnetGroups[?starts_with(ReplicationSubnetGroupIdentifier,'$RB_PREFIX')].ReplicationSubnetGroupIdentifier" --output text)"
  echo "Security groups:        $(aws ec2 describe-security-groups --filters "Name=group-name,Values=$RB_PREFIX*" --query 'SecurityGroups[].GroupName' --output text)"
  echo "Log groups:             $(aws logs describe-log-groups --log-group-name-prefix "dms-tasks-$RB_PREFIX" --query 'logGroups[].logGroupName' --output text)"
  echo "Objects in the bucket:  $(aws s3 ls "s3://$RB_BUCKET" --recursive | wc -l | tr -d ' ')"
}

scan() {
  local acct ip label pat c
  acct=$(aws sts get-caller-identity --query Account --output text)
  ip=$(curl -s -m 8 https://checkip.amazonaws.com | tr -d '\n')
  for label in "account id:$acct" "client ip:$ip" "bucket:${RB_BUCKET:-}" 'ARN:arn:aws' 'security group id:sg-[0-9a-f]{8}' 'subnet id:subnet-[0-9a-f]{8}' \
               'VPC id:vpc-[0-9a-f]{8}' 'RDS host:\.[a-z0-9]{10,14}\.[a-z]{2}-[a-z]+-[0-9]\.rds' 'resource id:[A-Z0-9]{26}' 'slot or uuid:[0-9a-f]{8}[-_][0-9a-f]{4}[-_][0-9a-f]{4}' 'IP address:([0-9]{1,3}\.){3}[0-9]{1,3}'; do
    pat=${label#*:}; [[ -z $pat ]] && continue
    c=$({ grep -rEc -- "$pat" logs README.md ./*.json docker-compose.yml 2>/dev/null || true; } | awk -F: '{ s += $NF } END { print s + 0 }')
    echo "${label%%:*}: $c"
  done
}

capture() {
  local s=${1:?step name} n f
  n=$(tr ' ' '\n' <<<"$STEPS" | grep -n -x -- "$s" | cut -d: -f1)
  [[ -n $n ]] || { echo "unknown step $s"; exit 1; }
  mkdir -p logs; f="logs/$(printf '%02d' "$n")-$s.txt"
  mask_env
  echo "== $f $(date -u +%H:%M:%S)"
  { echo "# ./run.sh $s, $(stamp)"; "$SELF" "$s" 2>&1 || echo "(the step ended with status $?)"; } | mask > "$f"
  echo "== $f done $(date -u +%H:%M:%S)"
}

case "${1:-}" in
  up) up ;;
  endpoints) endpoints ;;
  seed) seed ;;
  mysql-binlog-off) mysql_binlog_off ;;
  mysql-binlog-on) mysql_binlog_on ;;
  pg-start) pg_start ;;
  pg-cases) pg_cases ;;
  pg-fix) pg_fix ;;
  pg-lob) pg_lob ;;
  mysql-lob) mysql_lob ;;
  mysql-cases) mysql_cases ;;
  latency) latency ;;
  latency-fast) latency_fast ;;
  latency-poll) latency_poll ;;
  pg-ddl-fix) pg_ddl_fix ;;
  mysql-settings) mysql_settings ;;
  swap) swap ;;
  confirm) confirm ;;
  metrics) metrics ;;
  down) down ;;
  capture) capture "${2:-}" ;;
  all) for s in $STEPS; do "$SELF" capture "$s"; done ;;
  scan) scan ;;
  remask) mask_env; shift; [[ $# -gt 0 ]] || set -- logs/*.txt
          for f in "$@"; do mask < "$f" > "$SCR/m" && cat "$SCR/m" > "$f"; done ;;
  ticks) mask_env; need RB_BUCKET; ticks_report "${2:?since}" "${3:-}" | mask ;;
  tasklog) mask_env; tlog "${2:?task name}" "${3:-0}" "${4:-}" | mask ;;
  *) awk 'NR > 1 && /^set -euo/ { exit } NR > 1' "$0" ;;
esac; exit   # on the same line as esac, so bash has read the whole script before a step starts
