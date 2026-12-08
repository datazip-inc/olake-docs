# Lab: the MySQL binary log for change data capture

Backs the blog post at `blog/2025-03-18-binlogs.mdx` (`/blog/binlogs/`).

A change data capture (CDC) tool reads the MySQL binary log the way a replica does. This lab starts each MySQL version from its defaults, turns binary logging off and on, and shows what each `binlog_format` and `binlog_row_image` writes for the same statements. It also runs a point-in-time recovery, a binary log filter, a replica, checksums and compression. A Debezium connector then meets each setting that a CDC reader needs, to record what it reports.

Retention, purging and error 1236 are in the lab of the runbook `docs/runbooks/mysql/binlog-retention-error-1236.mdx`, not here.

## What you need

Docker with Compose, `curl` and `python3`. The MySQL steps need about 1.3 GB of free memory and publish no host port. The Debezium steps start Kafka and Kafka Connect as well, need about 2.5 GB, and publish the Kafka Connect REST port on 18185 (set `CONNECT_PORT` to change it).

The official MySQL images ship no `mysqlbinlog`. The lab builds its own image from each one (`mysql/Dockerfile`): the official image plus the `mysqlbinlog` binary from the MySQL client package of the same version, downloaded from `cdn.mysql.com` and checked against the MySQL signing key that the official image carries. The server binary is the official one.

The MySQL 5.7 image and the Debezium 1.9.7.Final image exist only for x86-64. On Apple silicon they run emulated and start slowly.

## Run it

```bash
./run.sh defaults         # MySQL 8.4.13 with no binary log options: the defaults
./run.sh log-bin-off      # binary logging off, on without a server ID, on with mysql/cdc.cnf
./run.sh up               # a fresh source with mysql/cdc.cnf
./run.sh formats          # STATEMENT, MIXED and ROW for the same statements
./run.sh error-1665       # STATEMENT with READ COMMITTED; who may change the format of a session
./run.sh row-image        # FULL, MINIMAL and NOBLOB for an UPDATE and a DELETE
./run.sh row-metadata     # MINIMAL and FULL: column names in the binary log
./run.sh transactions     # a SELECT, an open transaction, a ROLLBACK, a schema change
./run.sh big-transaction  # a 3 MB transaction with max_binlog_size = 4096
./run.sh compression      # binlog_transaction_compression OFF and ON
./run.sh checksum         # one changed byte in a closed file
./run.sh pitr             # a backup, a mistaken DELETE, and the replay around it
./run.sh filters          # binlog-ignore-db with STATEMENT and ROW; a BLACKHOLE table
./run.sh replication      # a replica: its dump thread, FLUSH BINARY LOGS, log_replica_updates
./run.sh statements       # statement, option and plugin names across versions
./run.sh down
```

`./run.sh all` runs every MySQL step in that order and captures each one under `logs/mysql-<version>/`. The version is set with `MYSQL_VERSION`:

```bash
MYSQL_VERSION=8.4.13 ./run.sh all
MYSQL_VERSION=8.0.46 ./run.sh all
MYSQL_VERSION=5.7.44 ./run.sh all
```

The Debezium steps (`dbz-up`, `dbz-ok`, `dbz-session`, `dbz-statement`, `dbz-row-image`, `dbz-noblob`, `dbz-compression`, `dbz-log-bin-off`) run together with `dbz-all`, captured under `logs/debezium-<version>-mysql-<version>/`:

```bash
MYSQL_VERSION=8.4.13 DEBEZIUM_IMAGE=quay.io/debezium/connect:3.7.1.Final ./run.sh dbz-all
MYSQL_VERSION=8.0.46 DEBEZIUM_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh dbz-all
MYSQL_VERSION=8.4.13 DEBEZIUM_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh dbz-all
```

The last run stops after `dbz-ok`, because Debezium 1.9.7 cannot take a snapshot of MySQL 8.4 and the other steps would only repeat that.

## The tables

`mysql/init.sql` creates:

- `inventory.customers`: five rows with a `TEXT` column, `notes`. Row 5 has age 25, which the `formats` step changes to 30.
- `inventory.bulk`: 1,000 rows, for statements that change many rows at once.
- `inventory.filler`: a `MEDIUMBLOB` column, for the large transaction.
- `shop.orders`: five orders, for the point-in-time recovery.
- `noise.ticks`: a database that the filter step leaves out of the binary log.
- Users `repl` (replication), `debezium` (the grants the Debezium MySQL connector documents) and `app` (table privileges only).

## What the runs showed: MySQL

Run on 2026-11-29 between 11:48 and 11:55 UTC, each version on a fresh container.

| Image | Digest | `mysqlbinlog` from |
| --- | --- | --- |
| `mysql:8.4.13` | `sha256:8c233bad33d520a7aae1c1e619c3a9775f4a1ba2d463d692fada04ec7f40be00` | `mysql-community-client-8.4.13-1.el9.aarch64.rpm` |
| `mysql:8.0.46` | `sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b` | `mysql-community-client-8.0.46-1.el9.aarch64.rpm` |
| `mysql:5.7.44` | `sha256:4bc6bc963e6d8443453676cae56536f4b8156d78bae03c0145cbe47c2aad73bb` (x86-64) | `mysql-community-client-5.7.44-1.el7.x86_64.rpm` |

| Step | MySQL 8.4.13 | MySQL 8.0.46 | MySQL 5.7.44 |
| --- | --- | --- | --- |
| `defaults` | `log_bin` ON, files `binlog.000001` and up, `server_id` 1, `binlog_format` ROW, `binlog_row_image` FULL, `binlog_row_metadata` MINIMAL, `binlog_checksum` CRC32, `sync_binlog` 1, `max_binlog_size` 1073741824, `binlog_expire_logs_seconds` 2592000, `log_replica_updates` ON. `expire_logs_days`: `ERROR 1193 Unknown system variable` | Same, and `expire_logs_days` = 0 | `log_bin` OFF, `server_id` 0, `binlog_format` ROW, `binlog_row_image` FULL, `log_slave_updates` OFF, `expire_logs_days` 0. `binlog_row_metadata`, `binlog_transaction_compression` and `binlog_expire_logs_seconds`: `ERROR 1193`. `SHOW BINARY LOGS`: `ERROR 1381 (HY000): You are not using binary logging` |
| `log-bin-off` | With `skip-log-bin`: `SHOW BINARY LOGS` gives `ERROR 1381`, `SHOW BINARY LOG STATUS` an empty result. `SET GLOBAL log_bin = ON` and `SET PERSIST log_bin = ON`: `ERROR 1238 (HY000): Variable 'log_bin' is a read only variable`. `log-bin` without `server-id` starts, with `server_id` 1 | Same, with `SHOW MASTER STATUS` | `ERROR 1381` and `ERROR 1238` as on 8.4 (`SET PERSIST` does not exist on 5.7). `log-bin` without `server-id` does not start: `You have enabled the binary log, but you haven't provided the mandatory server-id. Please refer to the proper server start-up parameters documentation` |
| `up` | `binlog_format = ROW` in the option file logs `[Warning] [MY-011070] [Server] 'binlog_format' is deprecated and will be removed in a future release.` at each start | Same | No warning |
| `formats` | `SET SESSION binlog_format` gives warning 1287 `'@@binlog_format' is deprecated and will be removed in a future release.` STATEMENT: each statement is a `Query` event; `UUID()` and `USER()` give note 1592 `Unsafe statement written to the binary log using statement format since BINLOG_FORMAT = STATEMENT. Statement is unsafe because it uses a system function that may return a different value on the replica.`; a `DELETE` that matched no rows is written. MIXED: the plain `UPDATE` is a statement, the `UUID()` and `USER()` updates are row events. ROW: every update is a row event with the whole row before and after; the `DELETE` that matched no rows writes nothing. The 1,000-row `UPDATE`: 529 bytes with STATEMENT or MIXED, 223,468 bytes in 28 `Update_rows` events with ROW | Same, 528 and 223,467 bytes | No warning 1287. Note 1592 says `on the slave`. 487 and 221,429 bytes |
| `error-1665` | STATEMENT with READ COMMITTED: `ERROR 1665 (HY000): Cannot execute statement: impossible to write to binary log since BINLOG_FORMAT = STATEMENT and at least one table uses a storage engine limited to row-based logging. InnoDB is limited to row-logging when transaction isolation level is READ COMMITTED or READ UNCOMMITTED.` MIXED and ROW with READ COMMITTED, and STATEMENT with REPEATABLE READ, write the row. The `app` user: `ERROR 1227 (42000): Access denied; you need (at least one of) the SUPER, SYSTEM_VARIABLES_ADMIN or SESSION_VARIABLES_ADMIN privilege(s) for this operation` | Same | Same `ERROR 1665`. The `app` user: `ERROR 1227 ... you need (at least one of) the SUPER privilege(s)` |
| `row-image` | FULL: the `UPDATE` of `age` and the `DELETE` carry all five columns, 926 bytes. MINIMAL: the `UPDATE` carries `@1` (the key) before and `@4` (age) after, the `DELETE` only `@1`, 810 bytes. NOBLOB: every column except the unchanged `TEXT` column `@5`, 885 bytes | Same, 925, 809 and 884 bytes | Same, 857, 747 and 816 bytes |
| `row-metadata` | MINIMAL: `mysqlbinlog --print-table-metadata` prints the column types without names. FULL: `` # Columns(`id` INT NOT NULL, `` ... and `# Primary Key(id)` | Same | `ERROR 1193` |
| `transactions` | A `SELECT` leaves the position where it was (158). During an open transaction (`trx_state` RUNNING, 1 row modified) the file holds only `Format_desc` and `Previous_gtids`; after `COMMIT` it holds `Anonymous_Gtid`, `Query` (BEGIN), `Table_map`, `Write_rows` and `Xid`. A transaction that ends with `ROLLBACK` leaves the position where it was (481). With ROW, `ALTER TABLE ... ADD COLUMN` and `DROP COLUMN` are `Query` events with the statement text | Same (157 and 480) | Same (154 and 450) |
| `big-transaction` | With `max_binlog_size = 4096`, three 1 MB rows in one transaction stay in one file of 3,000,702 bytes. `Binlog_cache_disk_use` goes from 1 to 2. Then 20 small inserts rotate the log by size: files of 4,321 bytes | Same, 3,000,701 and 4,320 bytes | Same, 3,000,662 and 4,179 bytes |
| `compression` | The 1,000-row `UPDATE`: 223,468 bytes uncompressed, 3,974 bytes with `binlog_transaction_compression = ON`, as one `Transaction_payload` event (ZSTD, 3,652 compressed bytes for 223,059). `mysqlbinlog -v` decodes the rows inside it | Same, 223,467 and 3,973 bytes | `ERROR 1193` |
| `checksum` | `binlog_checksum` CRC32, `source_verify_checksum` OFF, `replica_sql_verify_checksum` ON. After one byte of a `Write_rows` event is changed, `mysqlbinlog -v` prints `'checksum teZt'` with no error. `--verify-binlog-checksum`: `Event crc check failed! Most likely there is event corruption.` `SHOW BINLOG EVENTS` lists the event; with `source_verify_checksum = ON` it fails: `ERROR 1220 (HY000): Error when executing command SHOW BINLOG EVENTS: Error reading Log_event at position 368: Failed decoding event: Event crc check failed! Most likely there is event corruption.` | Same, at position 367 | Same, with `master_verify_checksum`. `ERROR 1220 ... Wrong offset or I/O error` |
| `pitr` | `mysqldump --source-data=2 --flush-logs` records `-- CHANGE REPLICATION SOURCE TO SOURCE_LOG_FILE='mysql-bin.000036', SOURCE_LOG_POS=158;`. `mysqlbinlog -v` shows the values of all 8 deleted rows, and each event header shows its time and server ID. The backup restores 5 rows; replaying from 158 to 477 and from 863 to the end gives all 10 rows. `mysqlbinlog --flashback`: `unknown option '--flashback'` | Same. `--source-data=2` writes `-- CHANGE MASTER TO MASTER_LOG_FILE='mysql-bin.000036', MASTER_LOG_POS=157;`. Replay from 157 to 476 and from 862 | Same with `--master-data=2`, position 154. Replay from 154 to 448 and from 809 |
| `filters` | `binlog-ignore-db = noise`. STATEMENT: `USE inventory` then an insert into `noise.ticks` is written; `USE noise` then an insert into `inventory.customers` is not; a transaction under `USE inventory` that writes both is written whole. ROW: no `noise` row is written, the `inventory` row after `USE noise` is, and the mixed transaction keeps only its `inventory` row. A BLACKHOLE table keeps 0 rows and its two rows are in the binary log | Same | Same |
| `replication` | The source shows the replica as a `Binlog Dump` thread of user `repl`. Two `FLUSH BINARY LOGS` while it reads: both threads `Yes`, 0 seconds behind, no error, the next row arrives. `log_replica_updates` 1: the replica's own binary log holds the row it applied | Same | `log_slave_updates` 0: the replica's own binary log does not hold the row. After a restart with `log-slave-updates = ON` it holds the next one |
| `statements` | `SHOW MASTER STATUS` and `SHOW MASTER LOGS`: `ERROR 1064`. `SHOW BINARY LOG STATUS` works. `mysqldump --master-data=2`: `WARNING: --master-data is deprecated and will be removed in a future version. Use --source-data instead.` `mysql_native_password` is DISABLED; `CREATE USER ... IDENTIFIED WITH mysql_native_password`: `ERROR 1524 (HY000): Plugin 'mysql_native_password' is not loaded`. New users get `caching_sha2_password` | `SHOW MASTER STATUS` works, `SHOW BINARY LOG STATUS`: `ERROR 1064`. Same `mysqldump` warning. `mysql_native_password` ACTIVE and accepted. New users get `caching_sha2_password` | `SHOW BINARY LOG STATUS`: `ERROR 1064`. `mysqldump --source-data=2`: `unknown variable 'source-data=2'`. New users get `mysql_native_password` |

## What the runs showed: Debezium

Run on 2026-11-29 between 12:01 and 12:16 UTC. `apache/kafka:4.3.1` (`sha256:77e3df9054047a88b520d0cc46e16696d3b22022e1d580aeccd2632df6532837`) was the broker in every run. The connector captures `inventory.customers`; each step registers a new connector with its own topic prefix.

| Step | Debezium 3.7.1.Final, Kafka Connect 4.3.1, MySQL 8.4.13 | Debezium 1.9.7.Final, Kafka Connect 3.2.0, MySQL 8.0.46 | Debezium 1.9.7.Final, Kafka Connect 3.2.0, MySQL 8.4.13 |
| --- | --- | --- | --- |
| Image | `quay.io/debezium/connect:3.7.1.Final`, `sha256:667078edf71f67610370592ca067370044f9c289d07d014093b1f8f034fa52ce` | `quay.io/debezium/connect:1.9.7.Final`, `sha256:fb17e65abdfa90962962bf6819b5937334591292a5174fcef9a1d9c48bb345ce` | Same |
| `dbz-ok` | `RUNNING`. 5 snapshot events, then the insert (`r:1` to `r:5`, `c:20`) | Same | Task `FAILED` in the snapshot: `java.sql.SQLSyntaxErrorException: You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near 'MASTER STATUS' at line 1`. No events |
| `dbz-session` | One session sets `binlog_format = 'STATEMENT'` and inserts row 21. The task stays `RUNNING` and logs `WARN ... Received DML 'INSERT INTO inventory.customers VALUES (21, ...)' for processing, binlog probably contains events generated with statement or mixed based replication format`. Row 21 never reaches the topic; row 22, written in ROW format after it, does | Same, from `MySqlStreamingChangeEventSource` | Not run |
| `dbz-statement` | Global `binlog_format = 'STATEMENT'`: task `FAILED`, `The database server is not configured to use a ROW binlog_format, which is required for this connector to work properly. Change the database configuration to use a binlog_format=ROW and restart the connector.` | `FAILED`, the same sentence with `The MySQL server` and `the MySQL configuration` | Not run |
| `dbz-row-image` | Global `binlog_row_image = 'MINIMAL'`: `FAILED`, `The database server is not configured to use a FULL binlog_row_image, which is required for this connector to work properly. Change the database configuration to use a binlog_row_image=FULL\|NOBLOB and restart the connector.` | `FAILED`, `... Change the MySQL configuration to use a binlog_row_image=FULL and restart the connector.` | Not run |
| `dbz-noblob` | Global `binlog_row_image = 'NOBLOB'`: `RUNNING`. An `UPDATE` of `age` on row 1 sends `"notes": "__debezium_unavailable_value"` in `before` and `after`, while the table holds `first customer` | `FAILED`, the same message as for MINIMAL | Not run |
| `dbz-compression` | Global `binlog_transaction_compression = ON`: both inserts arrive (`c:23`, `c:24`). The file holds two `Transaction_payload` events | The task stays `RUNNING`, but neither insert reaches the topic: 5 events, all from the snapshot. The worker logs no warning or error about the binary log | Not run |
| `dbz-log-bin-off` | The source with `skip-log-bin`: `FAILED`, `An exception occurred in the change event producer. This connector will be stopped.`, caused by `Cannot read the binlog filename and position via 'SHOW BINARY LOG STATUS'. Make sure your server is correctly configured` | `FAILED`, caused by `Cannot read the binlog filename and position via 'SHOW MASTER STATUS'. Make sure your server is correctly configured` | Not run |

## Files

- `docker-compose.yml`: the source, and the profiles `replication` (a replica), `filters` (a server with `binlog-ignore-db`) and `debezium` (Kafka in KRaft mode and Kafka Connect). Only the Connect REST port is published.
- `mysql/Dockerfile`: the lab image, the official MySQL image plus `mysqlbinlog`.
- `mysql/*.cnf`: the option file of each step. `cdc.cnf` is the one the post recommends.
- `mysql/init.sql`: the tables and users above.
- `run.sh`: every step above.
- `logs/`: the output of every step, one folder per version. `connect-log-excerpt.txt` in each Debezium folder holds the worker log lines about the binary log, warnings and errors.
