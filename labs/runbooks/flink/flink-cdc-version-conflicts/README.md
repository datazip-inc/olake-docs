# Lab: Flink CDC and Flink version conflicts

Backs the runbook at `docs/runbooks/flink/flink-cdc-version-conflicts.mdx`.

A Flink SQL job reads one MySQL table with the MySQL CDC connector and prints every change. Each case starts a Flink session cluster from one Flink image with one set of connector jars in `/opt/flink/lib`, submits the job with the SQL client, and prints what the SQL client, the job and the TaskManager said. A job that runs gets one inserted row, which it has to print as well. A second part builds a DataStream job with Maven and submits it to Flink 2.2.2.

## What you need

Docker with Compose, `curl`, `python3`, `perl`, `jq` and `unzip`. The three services have a `mem_limit` that adds up to 3840 MB. Port 18391 must be free, or set `FLINK_PORT`: it is the Flink REST port, which the script reads job states from.

The images take about 10 GB: six Flink images of 1.1 to 1.7 GB each, `mysql:8.0.46` (1.1 GB) and `maven:3.9.16-eclipse-temurin-17` (0.8 GB). All of them have an arm64 build, so nothing ran under emulation on Apple silicon.

`./run.sh fetch` downloads eleven jars from Maven Central into `./work/jars` (about 200 MB), which is not kept in the repository, and checks each against the SHA-1 that Maven Central lists. Nine are connector jars and one is the MySQL JDBC driver `mysql:mysql-connector-java:8.0.27`, the version the Flink CDC MySQL page names. Flink CDC 3.1.1 and 2.4.2 are only looked at by `./run.sh jars`; no case runs them.

## Run it

```bash
./run.sh fetch        # the connector jars and the MySQL JDBC driver, into ./work/jars
./run.sh jars         # what each jar is: coordinates, factory, class file versions, relocated Guava, driver
./run.sh docs         # the compatibility table, notes and FAQ entries from the Flink CDC docs; Maven Central versions
./run.sh images       # each Flink image: Flink and Java versions, the relocated Guava in its lib
./run.sh up           # MySQL 8.0.46; it stays up for every case
./run.sh cases        # list the cases
./run.sh case current # run one case
./run.sh maven        # the DataStream job built five ways with Maven
./run.sh datastream   # the two job jars that built, on Flink 2.2.2
./run.sh confirm      # the runbook's "Confirm the diagnosis" commands, on the two-jars case
./run.sh down
```

`./run.sh all` runs every step from `fetch` to `confirm`, captures each one as `logs/NN-<step>.txt` and removes the containers at the end.

| Case | Flink image | Jars in `/opt/flink/lib` |
| --- | --- | --- |
| `current` | `flink:2.2.2-scala_2.12-java17` | `flink-sql-connector-mysql-cdc-3.7.0-2.2.jar` and the driver |
| `no-jar` | `flink:2.2.2-scala_2.12-java17` | none |
| `no-driver` | `flink:2.2.2-scala_2.12-java17` | `flink-sql-connector-mysql-cdc-3.7.0-2.2.jar` |
| `thin-jar` | `flink:2.2.2-scala_2.12-java17` | `flink-connector-mysql-cdc-3.7.0-2.2.jar`, the DataStream jar, and the driver |
| `wrong-build-on-2.2` | `flink:2.2.2-scala_2.12-java17` | `flink-sql-connector-mysql-cdc-3.7.0-1.20.jar` and the driver |
| `cdc-3.5-on-2.2` | `flink:2.2.2-scala_2.12-java17` | `flink-sql-connector-mysql-cdc-3.5.0.jar` and the driver |
| `two-jars` | `flink:2.2.2-scala_2.12-java17` | 3.5.0 and 3.7.0-2.2, and the driver |
| `flink-2.3` | `flink:2.3.1-scala_2.12-java17` | 3.7.0-2.2 and the driver |
| `current-1.20` | `flink:1.20.6-scala_2.12-java11` | 3.7.0-1.20 and the driver |
| `wrong-build-on-1.20` | `flink:1.20.6-scala_2.12-java11` | 3.7.0-2.2 and the driver |
| `two-groups` | `flink:1.20.6-scala_2.12-java11` | `com.ververica` 3.0.1 and 3.7.0-1.20, and the driver |
| `java8` | `flink:1.20.6-scala_2.12-java8` | 3.7.0-1.20 and the driver |
| `java8-cdc-3.5` | `flink:1.20.6-scala_2.12-java8` | 3.5.0 and the driver |
| `older` | `flink:1.14.6-scala_2.12-java8` | `com.ververica` 2.2.1 |
| `cdc-2.1-on-1.14` | `flink:1.14.6-scala_2.12-java8` | `com.ververica` 2.1.1 |
| `cdc-2.1-legacy-source` | `flink:1.14.6-scala_2.12-java8` | 2.1.1, with `'scan.incremental.snapshot.enabled' = 'false'` |
| `older-legacy-source` | `flink:1.14.6-scala_2.12-java8` | 2.2.1, with `'scan.incremental.snapshot.enabled' = 'false'` |
| `cdc-1.3-on-1.14` | `flink:1.14.6-scala_2.12-java8` | `com.alibaba.ververica` 1.3.0 |
| `cdc-3.7-on-1.14-java11` | `flink:1.14.6-scala_2.12-java11` | 3.7.0-1.20 and the driver |
| `cdc-2.1-on-1.14-java11` | `flink:1.14.6-scala_2.12-java11` | 2.1.1 |
| `cdc-1.3-on-1.14-java11` | `flink:1.14.6-scala_2.12-java11` | 1.3.0 |

Flink CDC 3.0.1 and older carry the MySQL JDBC driver, so their cases add none.

## How the lab is built

- `sql/job.sql.tmpl` is the job of every case: a `mysql-cdc` table on `inventory.customers` read into a `print` sink, with checkpoints every 3 seconds. `run.sh` fills in the case name and, for two cases, an extra table option.
- Every case starts with the same 4 rows. If the job prints them, one row is inserted and the job has to print it too. A job that does not print its rows is watched for 45 seconds: its state and the metric `numRestarts` every 5 seconds, then its newest exception from the REST API.
- The restart strategy is Flink's default for a job with checkpoints. No case sets one.
- `docker-compose.yml` mounts each case's jars into `/opt/flink/lib` of the JobManager and the TaskManager, through the file `work/case.yml` that `run.sh` writes.
- The capture user has `RELOAD` and `LOCK TABLES` besides the grants the Flink CDC MySQL page lists, for the two cases with `'scan.incremental.snapshot.enabled' = 'false'`. In a trial run before the captured one, the older snapshot of 2.2.1 stopped without them: `User does not have the 'LOCK TABLES' privilege required to obtain a consistent snapshot by preventing concurrent writes to tables.`
- `datastream/` is the DataStream job: a `MySqlSource` printed as JSON. `pom.xml` takes the Maven group, the version, the source folder (`src/new` with the `org.apache.flink.cdc` imports, `src/old` with the `com.ververica.cdc` ones) and `-DpinGuava`, which declares `flink-shaded-guava` 31.1-jre-17.0.

## What the runs showed

`./run.sh all` ran on 2026-12-14 from 11:27:50 to 11:37:53 UTC, on fresh containers. After it, `fetch` and `jars` were run again with Flink CDC 3.1.1 and 2.4.2 added to the jars to look at, and the `confirm` step was added and run at 11:41 UTC; those three files under `logs/` are from the later runs.

| Component | Versions |
| --- | --- |
| Flink | 2.2.2 (commit ad40e7e) and 2.3.1 (ae887b4) on Java 17.0.21.1; 1.20.6 (d0c1816) on Java 11.0.33.1 and 1.8.0_514; 1.14.6 (a921a4d) on Java 1.8.0_345 and 11.0.16.1. One JobManager and one TaskManager |
| Relocated Guava in `flink-dist` | 1.14.6: `guava30`. 1.20.6: `guava31`. 2.2.2 and 2.3.1: `guava33` |
| MySQL | 8.0.46, `binlog_format` ROW, `binlog_row_image` FULL |
| Maven | 3.9.16 on Eclipse Temurin 17 |

What each jar is (`02-jars.txt`):

| Jar | Classes | Relocated Guava it uses / carries | Driver inside |
| --- | --- | --- | --- |
| SQL 3.7.0-2.2 | `org.apache.flink.cdc`, class file 55 (Java 11); also 26 classes in other Flink packages, among them `org.apache.flink.streaming.api.functions.source.SourceFunction` | `guava31` / `guava31` | No |
| SQL 3.7.0-1.20 | The same, with 15 classes in other Flink packages | `guava31` / `guava31` | No |
| DataStream 3.7.0-2.2 (`flink-connector-mysql-cdc`) | 0.4 MB, class file 55, no Debezium MySQL connector | `guava31` / none | No |
| SQL 3.5.0 | `org.apache.flink.cdc`, class file 52 (Java 8) | `guava31` / `guava31` | No |
| SQL 3.1.1 | The same; no Maven coordinates recorded in the jar | `guava31` / `guava31` | No |
| SQL 3.0.1 | `com.ververica.cdc`, class file 52 | `guava31` / `guava31` | Yes |
| SQL 2.4.2 | `com.ververica.cdc`, class file 52 | `guava30` / `guava30` | Yes |
| SQL 2.2.1 | `com.ververica.cdc`, class file 52 | `guava18` / `guava18` | Yes |
| SQL 2.1.1 | `com.ververica.cdc`, class file 52 | `guava18` / none | Yes |
| SQL 1.3.0 | `com.alibaba.ververica.cdc`, class file 52 | `guava18` / none | Yes |

The SQL cases. "Read" means `RUNNING` with 0 restarts, the 4 rows and the inserted row printed. "At the `INSERT`" means the SQL client stopped there and submitted no job.

| Case | Result | The line that names the cause |
| --- | --- | --- |
| `current` | Read | |
| `no-jar` | At the `INSERT` | `Could not find any factory for identifier 'mysql-cdc' that implements 'org.apache.flink.table.factories.DynamicTableFactory' in the classpath.`, then the 7 identifiers it found |
| `no-driver` | At the `INSERT` | `java.lang.NoClassDefFoundError: com/mysql/cj/jdbc/Driver` |
| `thin-jar` | At the `INSERT` | `java.lang.NoClassDefFoundError: org/apache/flink/cdc/debezium/utils/ResolvedSchemaUtils` |
| `wrong-build-on-2.2` | At the `INSERT` | `java.lang.NoClassDefFoundError: org/apache/flink/streaming/api/functions/source/SourceFunction` |
| `cdc-3.5-on-2.2` | At the `INSERT` | The same |
| `two-jars` | Submitted; `RESTARTING` at every reading, 8 restarts in 45 s, no row. 3.5.0 at class path position 6, 3.7.0-2.2 at 7 | `java.lang.NoSuchMethodError: 'void org.apache.flink.connector.base.source.reader.fetcher.SingleThreadFetcherManager.<init>(org.apache.flink.connector.base.source.reader.synchronization.FutureCompletingBlockingQueue, java.util.function.Supplier)'` |
| `flink-2.3` | Read | |
| `current-1.20` | Read | |
| `wrong-build-on-1.20` | At the `INSERT` | `java.lang.ClassNotFoundException: org.apache.flink.streaming.api.functions.source.legacy.SourceFunction` |
| `two-groups` | At the `INSERT` | `Multiple factories for identifier 'mysql-cdc' that implement 'org.apache.flink.table.factories.DynamicTableFactory' found in the classpath.`, naming `com.ververica.cdc.connectors.mysql.table.MySqlTableSourceFactory` and `org.apache.flink.cdc.connectors.mysql.table.MySqlTableSourceFactory` |
| `java8` | The SQL client did not start: `Failed to start the embedded sql-gateway.` | `java.lang.UnsupportedClassVersionError: org/apache/flink/cdc/connectors/mysql/table/MySqlTableSourceFactory has been compiled by a more recent version of the Java Runtime (class file version 55.0), this version of the Java Runtime only recognizes class file versions up to 52.0` |
| `java8-cdc-3.5` | Read | |
| `older` | Read | |
| `cdc-2.1-on-1.14` | Submitted; `RESTARTING` at every reading, 43 restarts in 45 s, no row | `java.lang.NoSuchMethodError: org.apache.flink.api.connector.source.SourceReaderContext.metricGroup()Lorg/apache/flink/metrics/MetricGroup;` |
| `cdc-2.1-legacy-source` | Submitted; `RESTARTING` at every reading, 43 restarts in 45 s, no row | `java.lang.NoClassDefFoundError: org/apache/flink/shaded/guava18/com/google/common/util/concurrent/ThreadFactoryBuilder` |
| `older-legacy-source` | Read | |
| `cdc-1.3-on-1.14` | At the `INSERT` | `java.lang.NoSuchMethodError: org.apache.flink.table.factories.DynamicTableFactory$Context.getCatalogTable()Lorg/apache/flink/table/catalog/CatalogTable;` |
| `cdc-3.7-on-1.14-java11` | At the `INSERT` | `java.lang.NoSuchMethodError: 'java.util.Map org.apache.flink.configuration.ReadableConfig.toMap()'` |
| `cdc-2.1-on-1.14-java11` | Submitted; `RESTARTING`, 43 restarts in 45 s, no row | `java.lang.NoSuchMethodError: 'org.apache.flink.metrics.MetricGroup org.apache.flink.api.connector.source.SourceReaderContext.metricGroup()'` |
| `cdc-1.3-on-1.14-java11` | At the `INSERT` | `java.lang.NoSuchMethodError: 'org.apache.flink.table.catalog.CatalogTable org.apache.flink.table.factories.DynamicTableFactory$Context.getCatalogTable()'` |

The DataStream job (`27-maven.txt`, `28-datastream.txt`), built against Flink 2.2.2:

| Build | Result |
| --- | --- |
| `-Dcdc.group=com.ververica -Dcdc.version=3.1.1` | `Could not find artifact com.ververica:flink-connector-mysql-cdc:jar:3.1.1 in central (https://repo.maven.apache.org/maven2)` |
| `-Dcdc.version=3.7.0`, the version in the MySQL CDC page's Maven snippet | `Could not find artifact org.apache.flink:flink-connector-mysql-cdc:jar:3.7.0 in central (https://repo.maven.apache.org/maven2)` |
| `-Dsrc=src/old` | `package com.ververica.cdc.connectors.mysql.source does not exist`, `package com.ververica.cdc.debezium does not exist` |
| The defaults | `BUILD SUCCESS`, with `flink-shaded-guava` 33.4.0-jre-20.0 in the jar: `dependency:tree -Dverbose` shows 31.1-jre-17.0 `omitted for conflict with 33.4.0-jre-20.0`. The jar has the `guava33` `ThreadFactoryBuilder` and not the `guava31` one. `flink run` on Flink 2.2.2: `java.lang.NoClassDefFoundError: org/apache/flink/shaded/guava31/com/google/common/cache/CacheLoader`, no job |
| `-DpinGuava` | `BUILD SUCCESS` with 31.1-jre-17.0 in the jar. On Flink 2.2.2: `RUNNING`, 0 restarts, 4 rows with `"op":"r"` and the inserted row with `"op":"c"` |

The `confirm` step (`29-confirm.txt`), on the `two-jars` set-up: Flink `2.2.2`, Java 17.0.21.1, the two connector jars at class path positions 6 and 7 and the driver at 16, `version=3.5.0` and `version=3.7.0-2.2` in the jars, `guava33` in `flink-dist` and `guava31` in the 3.7.0 jar, and after 30 seconds the `SingleThreadFetcherManager` error with `numRestarts` 7.

The `docs` step (`03-docs.txt`) holds the Flink CDC compatibility table, the MySQL page's notes on the driver and its Maven snippet with `3.7.0`, the FAQ entries on the two kinds of jar and on the Maven groups, and the versions Maven Central lists for each group, as fetched on 2026-12-14.

## Limits of these runs

- One machine, Apple silicon, arm64 images. Each case ran once.
- The MySQL CDC connector only. FLINK-39429, about the PostgreSQL connector on Flink 2.2, was not run.
- One job shape: one table into a `print` sink, submitted to a session cluster with the SQL client. Not run: application mode, Kubernetes, the YAML pipelines of Flink CDC 3.x, and the SQL client with `ADD JAR` or `-j`.
- Flink lines not run: 1.11 to 1.13, 1.15 to 1.19, 2.0 and 2.1. Flink CDC releases not run: 1.0 to 1.2, 1.4.0, 2.0, 2.3, 2.4, 3.1 to 3.4 and 3.6. Flink CDC 2.4.2 and 3.1.1 were only looked at.
- One DataStream job, on Flink 2.2.2 only. The pom of the Flink CDC DataStream API Package Guidance for Flink 2.2 was not built.
- The restart counts depend on the default restart strategy of each Flink version and on timing.

## Files

- `docker-compose.yml`: MySQL, the JobManager and the TaskManager. `FLINK_IMAGE` picks the Flink image, and `work/case.yml` adds the case's jars. Only the Flink REST port is published.
- `mysql/init.sql`: the `inventory.customers` table with 4 rows, and the capture user.
- `sql/job.sql.tmpl`: the SQL job.
- `datastream/`: the DataStream job and its `pom.xml`.
- `run.sh`: every step above.
- `logs/`: the output of every step. `NN-<case>.txt` holds the class path entries, the SQL client's output without stack frames, the job's states, its newest exception and the TaskManager's error lines.
