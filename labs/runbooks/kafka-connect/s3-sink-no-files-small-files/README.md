# Lab: a Kafka Connect S3 sink writes no files, or too many small ones

Backs the runbook at `docs/runbooks/kafka-connect/s3-sink-no-files-small-files.mdx`.

The Confluent S3 sink connector writes to MinIO, which stands in for Amazon S3. Each step creates a sink with one setting changed, then counts the objects it wrote under its own prefix and the records in each object. The first steps leave the bucket empty while the task runs (`flush.size` not reached, `rotate.interval.ms` ignored or waiting for a record), and the fix closes files on a schedule. The next steps fail the task before it writes (a record with a null value, no credentials, no bucket, Parquet without a schema). The last ones write too many small objects (`flush.size=3`, a short schedule on six partitions, a time-based partitioner on records from two hours), each with the settings that cut the number of objects.

## What you need

Docker with Compose, `curl`, `unzip` and `python3`. The three services have a `mem_limit` that adds up to 2688 MB. Port 18320 must be free, or set `CONNECT_PORT`.

`./run.sh fetch` downloads the S3 sink connector archive 12.1.16 from Confluent Hub (about 75 MB) into `./work`, which is not kept in the repository, checks it against the MD5 checksum that Confluent Hub lists, and unpacks it. The worker loads it from `/kafka/connect`. The connector is under the Confluent Community License.

## Run it

```bash
./run.sh fetch        # the S3 sink connector archive, into ./work
./run.sh up           # Kafka 4.3.1, MinIO, Kafka Connect 4.3.1 with the S3 sink 12.1.16; bucket lab-bucket
./run.sh no-flush     # 100 records, flush.size=1000; then 900 more records
./run.sh ignored      # rotate.interval.ms=10000 with the default partitioner
./run.sh record-time  # rotate.interval.ms=10000 on record time: 100 records, nothing for 60 s, then 1 record
./run.sh schedule     # rotate.schedule.interval.ms=30000 without timezone, then with timezone=UTC
./run.sh small-flush  # flush.size=3; then flush.size=500 with rotate.schedule.interval.ms=30000
./run.sh partitions   # 3 records a second for 60 s into a 1-partition and a 6-partition topic
./run.sh interleaved  # TimeBasedPartitioner, 200 records whose timestamps alternate between two hours
./run.sh tombstone    # a record with a null value, and an object path that contains "tombstone"
./run.sh credentials  # no AWS credentials, then the keys in the connector configuration
./run.sh bucket       # a bucket that does not exist, then the bucket created
./run.sh parquet      # ParquetFormat on JSON without a schema, then on JSON with a schema
./run.sh down
```

The steps share the topic `orders`, which `no-flush` creates, so run them once, in this order, on a fresh `up`. `./run.sh all` does that from `up` to `parquet`, captures each step under `logs/kafka-connect-<version>/`, writes `connect-log-excerpt.txt` and removes the containers at the end. It took 20 minutes on Kafka Connect 4.3.1 and 24 minutes on 3.2.0.

Old Kafka Connect, from an amd64 image (slow on Apple silicon):

```bash
CONNECT_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh all
```

Every connector writes JSON (`JsonFormat`) under `lab-bucket/<connector name>/`, reads with the JSON converter without schemas, sets `s3.part.size=5242880` (the plug-in default is 26214400) and reaches MinIO through `store.url=http://minio:9000`. The worker flushes offsets every 10 seconds (`OFFSET_FLUSH_INTERVAL_MS`; the Kafka Connect default is 60 seconds). Objects are counted with `mc` inside the MinIO container; the records in an object are its lines.

## What the runs showed

Run on 2026-11-28, each version from a fresh `up`. Both runs used the S3 sink connector 12.1.16 (Confluent Hub, released 2026-11-16), `apache/kafka:4.3.1` and `olakego/minio:RELEASE.2025-04-03T14-56-28Z`.

| Run | Worker | Started (UTC) | Took |
| --- | --- | --- | --- |
| `logs/kafka-connect-4.3.1` | `quay.io/debezium/connect:3.7.1.Final`: Kafka Connect 4.3.1, Java 25.0.5 | 13:48 | 20 min |
| `logs/kafka-connect-3.2.0` | `quay.io/debezium/connect:1.9.7.Final`: Kafka Connect 3.2.0, Java 11.0.17 | 14:09 | 24 min |

"Objects" are the objects under the connector's prefix, counted by `files`. "Group" is the consumer group `connect-<connector name>` as `CURRENT-OFFSET` of `LOG-END-OFFSET`, where `-` means no committed offset. Each step's file under `logs/` holds the full output.

| Step | What was done | Kafka Connect 4.3.1 | Kafka Connect 3.2.0 |
| --- | --- | --- | --- |
| `up` | Worker, plug-in and defaults from `GET /connector-plugins/io.confluent.connect.s3.S3SinkConnector/config` | S3 sink listed as `12.1.16`. `flush.size` required with no default; `rotate.interval.ms` and `rotate.schedule.interval.ms` `-1`; `rotate.file.on.partition.change` `true`; `timezone` empty; `behavior.on.null.values` `fail`; `report.null.values.to.dlq` `true`; `s3.part.size` `26214400`; credentials provider `software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider` | The same answer, word for word |
| `no-flush` | 100 records, `flush.size=1000`; then 900 more | Task `RUNNING`, 0 objects after 60 s, group `-` of 100. 247 s later: `DIAGNOSTIC: Connector has 100 total buffered records for orders-0 (flush size limit: 1000, ...)`, still 0 objects. After the 900: 1 object of 1000 records, `ROTATION TRIGGERED: Flush size limit reached ... records processed: 1000 (limit: 1000)`, group 1000 of 1000 | Same |
| `ignored` | `rotate.interval.ms=10000`, default partitioner, `flush.size=5000`, on the 1000 records | `WARN ... Property 'rotate.interval.ms' is set to '10000ms' but partitioner is not an instance of 'io.confluent.connect.storage.partitioner.TimeBasedPartitioner'. This property is ignored.` The `DIAGNOSTIC` line says `time-based rotation: ENABLED`. 0 objects after 60 s, group `-` of 1000 | Same |
| `record-time` | Hourly `TimeBasedPartitioner`, `timestamp.extractor=Record`, `rotate.interval.ms=10000`, `flush.size=1000`; 100 records, 60 s of nothing, 1 record | 0 objects after the 60 s, group `-` of 100. After the record: 1 object of 100 records, `Periodic time interval rotation ... time elapsed: 63070ms (limit: 10000ms), records in file: 100`, group 100 of 101 | Same, `time elapsed: 62951ms` |
| `schedule` | `rotate.schedule.interval.ms=30000`, `flush.size=5000`; without `timezone`, then `timezone=UTC` | Without: HTTP 201, then connector `FAILED` with no task: `ConfigException: timezone configuration must be set when using rotate.schedule.interval.ms`. With `UTC`: first object 20 s after the change, 1 object of 1000 records, `Scheduled time rotation`, group 1000 of 1000. No further object in the next 60 s | Same |
| `small-flush` | `flush.size=3`; then `flush.size=500` with `rotate.schedule.interval.ms=30000` and `timezone=UTC` | 333 objects of 3 records (99 to 111 bytes), 333 `Flush size limit reached` lines, group 999 of 1000. Then 2 objects of 500 records, group 1000 of 1000 | Same |
| `partitions` | 180 records over 60 s into `trickle1` (1 partition) and `trickle6` (6 partitions), `flush.size=1000` | 10 s schedule: `trickle1` 7 objects (12 to 30 records, average 25.7), `trickle6` 41 objects (1 to 11, average 4.4). 60 s schedule on `trickle6`: 12 objects, 2 per partition (6 to 26, average 15.0). 60 `Scheduled time rotation` lines | 7 objects (9 to 30, 25.7); 42 objects (1 to 10, 4.3); 12 objects, 2 per partition (5 to 27, 15.0). 61 lines |
| `interleaved` | Hourly `TimeBasedPartitioner`, `timestamp.extractor=RecordField` on `ts`; 200 records alternating between 10:59:50 and 11:00:10 UTC | (a) `rotate.interval.ms=600000`: 199 objects of 1 record (100 under `hour=10`, 99 under `hour=11`), 199 `Partition change rotation` lines, group 199 of 200. (b) `rotate.schedule.interval.ms=30000` instead: 2 objects of 100. (c) `rotate.interval.ms=600000`, `rotate.file.on.partition.change=false`, `rotate.schedule.interval.ms=30000`: 2 objects of 100 | Same |
| `tombstone` | 7 records, a null value at offset 3, `flush.size=3`; then `errors.tolerance=all` with a dead letter queue; then `behavior.on.null.values=ignore`; then `ignore` with the queue; then `ignore` under the prefix `s3-tombstone/`, and `tombstone.encoded.partition=null-values` | Default: task `FAILED`, `Null valued records are not writeable with current behavior.on.null.values 'settings.`, 0 objects. With the queue: `FAILED` again after a restart, 0 objects, 0 records in `dlq.deletes`. `ignore`: the task restarted by itself, 2 objects of 3 (start offsets 0 and 4), group 7 of 7. `ignore` with the queue: 2 objects, 1 record in `dlq.deletes` with `__connect.errors.stage:TASK_PUT` and `Skipping null value record.`. Under `s3-tombstone/`: `FAILED` at offset 0, `Value writer not configured for SinkRecord: ... tombstonePartition: tombstone`, 0 objects; with `null-values`: 2 objects of 3 | Same |
| `credentials` | No `AWS_*` variables, no keys in the connector; then the keys | Task `FAILED`: `SdkClientException: Unable to load credentials from any of the providers in the chain AwsCredentialsProviderChain(...)`, 0 objects. With the keys: 10 objects of 100 records | Same |
| `bucket` | `s3.bucket.name=no-such-bucket`; then `mc mb` and a task restart | Task `FAILED`: `ConnectException: Non-existent S3 bucket: no-such-bucket`. Then 10 objects of 100 records | Same |
| `parquet` | `ParquetFormat` on the JSON records without a schema; then on 300 records in the JSON converter envelope with `schemas.enable=true` | Task `FAILED`: `Caused by: java.lang.NullPointerException: Cannot invoke "org.apache.kafka.connect.data.Schema.type()" because "schema" is null`, 0 objects. With a schema: 3 `.snappy.parquet` objects of 1750 to 1757 bytes, group 300 of 300 | `Caused by: java.lang.NullPointerException` with no message, and `Error: null` in the log line. With a schema: 3 objects of 1749 to 1757 bytes |

The 3.2.0 worker also logs `WARN ... The configuration '...' was supplied but isn't a known config.` for worker settings that its consumers do not use, such as `metrics.context.connect.group.id`. Those lines are in the step files and in `connect-log-excerpt.txt`, and have nothing to do with the sink.

## Limits of these runs

- One machine, Apple silicon. The 1.9.7.Final image ran under x86 emulation.
- MinIO, not Amazon S3. Nothing in these logs comes from AWS: not the credentials chain on an EC2 instance or in a container with a role, not the IAM permissions, and not the bucket region.
- One version of the connector, 12.1.16, on both workers. Older connector versions were not run.
- JSON and Parquet formats only. Avro and the Schema Registry were not run.
- Each case ran once per version. The counts of the `partitions` step depend on timing and change from run to run.
- `behavior.on.null.values=write`, `rotate.interval.ms` with the `Wallclock` extractor, topic-renaming transformations and memory use with many open files were not run.

## Files

- `docker-compose.yml`: Kafka in KRaft mode, MinIO, and a Kafka Connect worker whose image comes from `CONNECT_IMAGE`. The S3 sink plug-in is mounted from `./work`. Only the Connect REST port is published.
- `run.sh`: every step above. `sink` builds a connector configuration, `files` counts the objects under a prefix and the records in each, `group` prints the sink's consumer group.
- `logs/`: the output of the two runs, one folder per Kafka Connect version. `NN-<step>.txt` is the output of one step; `connect-log-excerpt.txt` holds the worker log lines from the S3 sink without the per-file commit lines.
