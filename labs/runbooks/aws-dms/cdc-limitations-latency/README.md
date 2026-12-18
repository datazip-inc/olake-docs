# Lab: AWS DMS CDC limitations and latency, by source engine

Backs the runbook at `docs/runbooks/aws-dms/cdc-limitations-latency.mdx`.

AWS Database Migration Service (AWS DMS) runs only on AWS, so this lab runs there: `run.sh` creates two Amazon RDS sources, RDS for PostgreSQL 18.7 and RDS for MySQL 8.4.13, a replication instance with the AWS DMS engine 3.6.1, and one Amazon S3 target endpoint. It runs one task per source, full load and then change data capture (CDC), and makes the changes that AWS documents as limits, one case at a time. It prints what the task counted, what it wrote to S3, its log, and the `CDCLatencySource` and `CDCLatencyTarget` metrics. `down` deletes all of it.

The only things on your machine are the two database clients in `docker-compose.yml`, pinned to the versions of the sources (`postgres:18.7` and `mysql:8.4.13`), and the AWS CLI.

## What you need

- The AWS CLI v2, Docker with Compose v2, `curl`, `perl` and `python3`.
- An AWS account and a region with AWS DMS. The runs used `ap-south-1`.
- A VPC whose subnets reach the internet, and three of its subnets (the runs used the default VPC). The RDS instances and the replication instance are publicly accessible, and the security group lets in ports 5432 and 3306 only from your address (/32) and from its own members, which is how the replication instance reaches the databases.
- An S3 bucket. The lab writes only under `s3://<bucket>/<prefix>/` and `down` deletes that prefix.
- The IAM roles AWS DMS needs: `dms-vpc-role`, `dms-cloudwatch-logs-role`, and a role DMS can assume to write to the bucket (`RB_S3_ROLE`, default `dms-s3-target-role`). The lab does not create roles.
- Permission to create and delete RDS instances, DB parameter groups and DB subnet groups, the AWS DMS resources, one security group, and to read and delete the `dms-tasks-<replication instance>` log group.

Cost, on demand in `ap-south-1` (AWS Price List API, checked Dec 2026): two `db.t4g.micro` instances at $0.021 an hour each plus 20 GB of gp3 storage, one `dms.t3.small` at $0.053 an hour with 50 GB of storage included, and three public IPv4 addresses at $0.005 an hour each. That is about $0.11 an hour; the S3 requests, the CloudWatch Logs and the transfer between zones added a few cents.

## Run it

```bash
export RB_PROFILE=<aws cli profile> RB_VPC=<vpc id> RB_SUBNETS="<subnet id> <subnet id> <subnet id>" RB_BUCKET=<bucket>
./run.sh up                 # security group, subnet and parameter groups, RDS for PostgreSQL 18.7 and MySQL 8.4.13, DMS 3.6.1
./run.sh endpoints          # source and target endpoints, and a connection test of each
./run.sh seed               # the tables of the cases on both sources
./run.sh mysql-binlog-off   # the MySQL task while binary logging is off
./run.sh mysql-binlog-on    # automated backups on, binary log retention, the task again
./run.sh pg-start           # the PostgreSQL task: full load, then CDC
./run.sh pg-cases           # no primary key, a primary key update, TRUNCATE, a 100,000 character value, partitions
./run.sh pg-fix             # REPLICA IDENTITY FULL, a reload, then a primary key and a reload
./run.sh mysql-cases        # cascades, a trigger instead, generated columns, a 100,000 character value, a primary key update
./run.sh pg-lob             # LobMaxSize 256 on the PostgreSQL task, an update, a reload of the table
./run.sh mysql-lob          # the same on the MySQL task
./run.sh latency            # one insert a second on both sources, and a transaction held open for 4 minutes
./run.sh latency-fast       # the same load with CdcMaxBatchInterval 10
./run.sh latency-poll       # the same load on MySQL with EventsPollInterval 1
./run.sh pg-ddl-fix         # HandleSourceTableTruncated and HandleSourceTableDropped off, the partitioned parent excluded
./run.sh mysql-settings     # binlog_row_image MINIMAL, binlog_format STATEMENT, binary log transaction compression
./run.sh swap               # an S3 endpoint that holds an hour of changes, and 1.2 GB of inserts
./run.sh confirm            # the commands of the runbook's "Confirm the diagnosis" section
./run.sh metrics            # CDCLatencySource and CDCLatencyTarget for the whole run
./run.sh down               # delete everything, empty the prefix, list what is left
```

`./run.sh capture STEP` runs one step and writes its output to `logs/NN-STEP.txt`, through the masking filter. `./run.sh all` captures every step in this order. `./run.sh scan` counts the lines in this folder that still hold a value the filter should have removed, `./run.sh remask` runs the logs through the filter again, and `./run.sh tasklog TASK` and `./run.sh ticks SINCE` print a task's log and the latency report, masked.

Optional settings: `RB_REGION` (default `ap-south-1`), `RB_AZ` (one Availability Zone for the three instances), `RB_PREFIX` (default `dms-test-rb`, the start of every resource name and of the S3 prefix), `RB_S3_ROLE`, `RB_TAG` (default `Purpose=dms-test`, set on every resource), and `RB_SECRETS`.

## How the lab is built

- `up` writes a random master password to `RB_SECRETS` (default `~/.config/runbook-aws-dms/secrets.env`), outside the repository. The RDS and endpoint requests that carry it are written to a private temporary folder with mode 0600 and passed with `--cli-input-json`, so the password is never on a command line or in a log. The client containers read it from an env file next to the secrets file.
- The PostgreSQL endpoint uses `SslMode` `require`, which RDS for PostgreSQL 18 needs. The MySQL endpoint uses `none`: AWS DMS refused `require` for MySQL (`The require SSL mode is not supported by the 'mysql' engine.`), and `verify-ca` needs a certificate imported into DMS.
- Both RDS instances start with automated backups off. On RDS for MySQL that also means binary logging is off, which is the first MySQL case. The PostgreSQL parameter group sets `rds.logical_replication` to 1; the MySQL one keeps the engine defaults, except `log_bin_trust_function_creators`, which lets the master user create the trigger of `mysql-cases` once binary logging is on.
- Each task is full load and CDC from one source (`table-mappings-pg.json`: schema `lab`; `table-mappings-mysql.json`: database `appdb`) into the same S3 endpoint. `task-settings.json` turns logging on, drops and creates the target tables, and keeps the large object (LOB) settings at their defaults: limited LOB mode, `LobMaxSize` 32 KB.
- The S3 endpoint writes CSV files with a header row (`AddColumnName`), the operation in the first column (`I`, `U` or `D`, also on full load rows) and a `commit_ts` column, which for a CDC row holds the source commit time (`TimestampColumnName`). `CdcMaxBatchInterval` (60 seconds) and `CdcMinFileSize` (32,000 KB) start at their defaults.
- The latency steps insert one row a second from a procedure on each source (`lab.ticks` and `appdb.ticks`), so that the time of every change is known. They compare `commit_ts` with the time S3 gives each file, and read `CDCLatencySource` and `CDCLatencyTarget` per minute from CloudWatch.
- A changed endpoint is retried and then waited for (`ep_modify`): DMS refused a change for a second after its tasks showed `stopped`, and tests an endpoint again after a change, and a task does not start before that test has passed.
- `run.sh` ends with `esac; exit` on one line, so bash has read the whole file before a step starts and the file can be edited while a step runs.
- Every captured log goes through `mask()` in `run.sh`: the account id, your address, the bucket name, ARNs, resource ids, RDS host names and IP addresses become `<account-id>`, `<client-ip>`, `<bucket>`, `<arn>`, `<id>` and `<ip>`.

## What the runs showed

The runs were on 16 December 2026, from 05:44 to 08:12 UTC, in `ap-south-1c`; the instances existed from 05:45 to 08:11. They were not one `./run.sh all`: the steps ran one by one in the order of the table, and some ran at the same time, each on its own task: `mysql-binlog-off` with `pg-start`, `mysql-binlog-on` with `pg-cases`, `pg-fix` with `mysql-cases`, `pg-lob` with `mysql-lob`, and `latency-poll` with `pg-ddl-fix`.

| Component | Versions |
| --- | --- |
| AWS DMS | 3.6.1, build 3.6.1.R4278 in the task log, `dms.t3.small`, 50 GB, single-AZ |
| Sources | Amazon RDS for PostgreSQL 18.7 (slot plugin `test_decoding`) and RDS for MySQL 8.4.13, both `db.t4g.micro` with 20 GB gp3 |
| Target | Amazon S3 endpoint, CSV |
| Clients | `postgres:18.7` and `mysql:8.4.13` images, AWS CLI 2.32.31, Docker Compose 5.3.0 on macOS on Apple silicon |

| Step | Log | What it showed |
| --- | --- | --- |
| `up` | `01` | Security group with four inbound rules (5432 and 3306, each from `<client-ip>/32` and from the group), the subnet groups, the parameter groups (`rds.logical_replication` 1; `log_bin_trust_function_creators` 1), both RDS instances with backup retention 0, and the replication instance: available at 05:58:23, 12 minutes after the create calls |
| `endpoints` | `02` | PostgreSQL endpoint with `SslMode` `require`, MySQL endpoint with `none`, S3 endpoint with `CdcMaxBatchInterval` 60 and `CdcMinFileSize` 32000; all three connection tests `successful`, the MySQL one while binary logging was off |
| `seed` | `03` | PostgreSQL `wal_level` `logical`, `logical_decoding_work_mem` 65536 (kB). MySQL `log_bin` `OFF`, `binlog_format` `ROW`, `binlog_row_image` `FULL`, `binlog_checksum` `CRC32`, `binlog_transaction_compression` `OFF` |
| `mysql-binlog-off` | `04` | The task went `running` and then `failed` at 06:05:24: `Last Error  Failed in resolving configuration. Stop Reason FATAL_ERROR Error Level FATAL`. Its log at 06:03:28: `Task error notification received from subtask 0, thread 0, status 1020418` and `Error Code [10001] : Binary Logging must be enabled for MySQL server [1020418]`. Every table stayed `Before load` |
| `mysql-binlog-on` | `05` | Backup retention 1: the instance was `modifying` from 06:07:08 to 06:11:36, then `log_bin` `ON`. `binlog retention hours` 24. `reload-target`: all 8 tables `Table completed` 43 seconds after the start |
| `pg-start` | `06` | Slot with `test_decoding`, event trigger `awsdms_intercept_ddl`. `Column 'status' was removed from table definition 'lab.events_nopk': the column data type is LOB and the table has no primary key or unique index`. The full load wrote the rows of `lab.measures` again in the folders of both partitions |
| `pg-cases` | `07` | No primary key: the insert and the update written with `id` only, the delete `was ignored as it does not have a Primary Key`. Primary key update: `U,...,10,new`. `TRUNCATE`: `Truncate/Delete s3 bucket prefix dms-test-rb/lab/scratch/`. 100,000 characters: `truncated to 32768 bytes, actual length: 200000 bytes`, 16,384 characters in S3. Partitions: a new partition reloaded the parent; `TRUNCATE` and `DROP` of partitions deleted their folders |
| `pg-fix` | `08` | `REPLICA IDENTITY FULL`: the next delete arrived as `D`, the `status` column stayed removed, also after a reload. Primary key and a reload: `status` back, `U,...,5,shipped` and `D,...,4,new` |
| `mysql-cases` | `09` | Binary log row events only for `appdb.parent`; `child` counted 0 deletes and 0 updates. Trigger: `Delete_rows` for `appdb.child_trg` and `D` rows for 11 and 12. Generated columns `v` (VIRTUAL) and `s` (STORED) arrived with the right values. `LONGTEXT`: 32,768 characters, `Truncation of a column occurred while fetching a value`. Primary key update: `U,...,10,new`. `commit_ts` in whole seconds |
| `pg-lob` | `10` | `LobMaxSize` 256: the update arrived with 100,000 characters, and the reload wrote them into the load file. On the resume: `Table 'lab'.'measures' [ID=4] has been dropped and will be ignored for replication.` |
| `mysql-lob` | `11` | The same on MySQL: 100,000 characters in the update and in the reloaded load file |
| `latency` | `12` | One insert a second for 8 minutes, `CdcMaxBatchInterval` 60: a file a minute per table; the oldest row of each file 60.1 to 60.9 seconds after its commit on PostgreSQL and 65 to 66 on MySQL, the newest 0.8 to 1.6 and 6. `CDCLatencySource` and `CDCLatencyTarget` 0.0 every minute on the PostgreSQL task, 1 to 5 on the MySQL task. A transaction held open for 4 minutes: its rows carried the commit time and arrived 2 seconds (PostgreSQL) and 66 seconds (MySQL) after the commit; no metric rose |
| `latency-fast` | `13` | `CdcMaxBatchInterval` 10 (both tasks stopped, the endpoint changed, both resumed), one insert a second for 6 minutes: a file every 10 to 11 seconds per table, 36 files for 360 rows of `lab.ticks`; the oldest row of a file 10.0 to 11.0 seconds after its commit on PostgreSQL and 15 to 16 on MySQL, the newest 0 to 2 and 6 to 7. The metrics did not change: 0.0 on the PostgreSQL task, 1 to 4 on the MySQL task |
| `latency-poll` | `14` | `EventsPollInterval` 1 on the MySQL endpoint (with `CdcMaxBatchInterval` still 10), one insert a second for 5 minutes: the oldest row of a file 11 to 12 seconds after its commit, the newest 1 to 3 (15 to 16 and 6 to 7 with the default of 5). `CDCLatencySource` 1 or less |
| `pg-ddl-fix` | `15` | `ChangeProcessingDdlHandlingPolicy` with `HandleSourceTableTruncated` and `HandleSourceTableDropped` false, and `lab.measures` excluded (`table-mappings-pg-no-parent.json`); `reload-target`. No `lab.measures` in the task; a row inserted through the parent arrived once, in `lab/measures_2027_01/`. `TRUNCATE` of `lab.scratch` and `lab.measures_2027_01`: no `Truncate/Delete` line, 0 DDLs counted, every object kept. The parent's old load file stayed in S3 |
| `mysql-settings` | `16` | `binlog_row_image` `MINIMAL` from the parameter group: an update of `note` arrived as `U,...,1,,minimal`, with `src_ts` empty; under `FULL` the same update carried every column. `binlog_format` `STATEMENT`: an `UPDATE` and an `INSERT` never arrived, the counts did not move, no log line. `binlog_transaction_compression` on for one session: an `INSERT` and an `UPDATE` never arrived, and the log had `Unexpected log event type '40' ignored`. The task stayed `running` throughout |
| `swap` | `17` | `CdcMaxBatchInterval` 3600 and `CdcMinFileSize` 2000000, then 1,200,000 rows of 1,000 characters (a 1,365 MB table) in 59 seconds: all counted by 07:23:11, `CDCChangesMemoryTarget` at most 100,000, `CDCChangesDiskTarget` 0, and no `Reading from source is paused` or swap line in 19 minutes. No S3 file for the table until the task was stopped, then one of 1,244,488,917 bytes. The slot held 1,321 MB of WAL after the inserts and 407 MB at the end |
| `confirm` | `18` | The runbook's commands: the task log lines of each issue; `audit_nopk \| d \| payload jsonb, note text` for a table made without a key; `child_ibfk_1` with `CASCADE`; in `mysql-bin-changelog.000016` the two statements as `Query` events and two `Transaction_payload` events with `compression='ZSTD'`. Every table statistic read 0 after the resumes |
| `metrics` | `19` | Both metrics per minute from 06:23 to 07:59: on the PostgreSQL task 0, except `CDCLatencyTarget` 2, 13 and 44 seconds during `swap`; on the MySQL task 1 to 5 seconds |
| `down` | `20` | Tasks, endpoints, the replication instance and both RDS instances deleted (the instances were gone at 08:11:36), then the subnet groups, parameter groups, the log group `dms-tasks-dms-test-rb-ri` and the security group, and the S3 prefix emptied. Every listing of what was left came back empty, and the checks run again after the step counted 0 of each and 0 objects in the bucket |
Some logs hold more than one run of their step, or lines added afterwards:

- `01-up.txt` is the fourth run of `up`. The first two stopped at `InsufficientDBInstanceCapacity` for `db.t4g.micro` with gp3 storage in `ap-south-1a` and then `ap-south-1b`, so the runs set `RB_AZ=ap-south-1c`. The third created both RDS instances there and stopped at a fault in the script's check for an existing replication subnet group, since fixed; the fourth created the subnet group and the replication instance and reused the rest. Its last line, a bash syntax error, came from `run.sh` being edited while the step ran, after the step had finished; `run.sh` now ends with `esac; exit`.
- `02-endpoints.txt` is the second run. The first created the PostgreSQL endpoint and stopped at `InvalidParameterCombinationException ... The require SSL mode is not supported by the 'mysql' engine.`; that endpoint was deleted before the second run.
- `04-mysql-binlog-off.txt` ends with lines added after the step with `./run.sh tasklog`. The step kept only `E` and `W` lines then, and `Task error notification received from subtask 0, thread 0` is an `I` line; the step's filter now includes it.
- `08-pg-fix.txt` ends with a first attempt at the `LobMaxSize` change, which stopped at the AWS CLI waiter `replication-task-ready`: it treats the `modifying` status as a failure, and a task that has run goes back to `stopped`, not `ready`. That part is now the `pg-lob` step.
- `12-latency.txt` ends with the per-file report computed again after the step with `./run.sh ticks`, with the wait of the oldest row of each file added.
- `13-latency-fast.txt` is the third run. The first stopped at `Endpoint cannot be modified with starting, running or testing tasks.` one second after both tasks showed `stopped`; the second at `Test connection for replication instance dms-test-rb-ri and endpoint dms-test-rb-s3-tgt should be successful for starting the replication task`, because DMS tests an endpoint again after a change. `ep_modify` in `run.sh` now retries and waits for that test.
- `16-mysql-settings.txt` is the second run. The first changed `binlog_row_image` while updating a table of two columns, where a minimal row image holds the same as a full one, and then stopped at `InvalidDBParameterGroupState` because RDS was still applying the previous change to the parameter group. The step now updates one column of a three-column table and waits for the parameter group to be `in-sync` before each change.
- `18-confirm.txt` is the third run. The first two filtered the task log for words that also matched information lines and read only the newest binary log files, which RDS replaces every 5 minutes. The run's filter for binary log `Query` events looked for the lab's own statements (`statement|compressed`); `run.sh` now looks for `INSERT|UPDATE|DELETE`, as the runbook does, which matches the same events.
- `20-down.txt` ends with the checks run again after the step. The step's own bucket line printed nothing, because its query fails on an empty bucket; `run.sh` now counts the objects with `aws s3 ls`.
- Logs `01` to `06` were run through `mask()` again after two rules were added to it, for replication slot names and internal host names.

## Limits of these runs

- One account, one region and one Availability Zone (`ap-south-1c`), the smallest sizes (`db.t4g.micro`, `dms.t3.small`), and each case run once.
- AWS DMS 3.6.1 only. 3.5.4, the other engine version in service on the day, takes no new instances after 31 January 2027 and was not run.
- One target: Amazon S3 with CSV files. No Parquet, no relational, Kinesis or Kafka target, so nothing here shows what DMS does to target tables, foreign keys or generated columns on a database.
- PostgreSQL through `test_decoding` only; `pglogical` was not installed. No Aurora, self-managed, Oracle or SQL Server source.
- The MySQL endpoint ran without TLS (`SslMode` `none`).
- The latency loads were one row a second, and the swap file attempt one burst of 1.2 GB; the `Reading from source is paused` message did not occur.
- Table statistics start again from 0 when a task is started or resumed, so the counts in later logs cover only the time since the last start.

## Files

- `docker-compose.yml`: the two database clients, `postgres:18.7` and `mysql:8.4.13`.
- `run.sh`: every step above, and the masking filter.
- `task-settings.json`: the task settings both tasks started with.
- `table-mappings-pg.json`, `table-mappings-mysql.json`: the table selection of each task; `table-mappings-pg-no-parent.json`: the PostgreSQL selection without the partitioned parent, used by `pg-ddl-fix`.
- `logs/`: the output of every step, `NN-<step>.txt`, masked.
