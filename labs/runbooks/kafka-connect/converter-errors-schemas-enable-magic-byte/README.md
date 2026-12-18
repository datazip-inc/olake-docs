# Lab: Kafka Connect converter errors: schemas.enable, Unknown magic byte, Schema Registry

Backs the runbook at `docs/runbooks/kafka-connect/converter-errors-schemas-enable-magic-byte.mdx`.

File sinks from Apache Kafka read the same records with the JSON converter and with the Confluent Avro converter, which keeps its schemas in a Confluent Schema Registry. Each case changes one converter setting, then prints the task state, the exception lines of the trace, the worker's `Set up the ... converter` lines and what the sink wrote. The file sink writes each record value as one line, so a line shows what the converter produced: `Struct{...}` for a value with a schema, `{...}` for a value without one.

## What you need

Docker with Compose, `curl`, `unzip` and `python3`. The three services have a `mem_limit` that adds up to 3008 MB, and the second registry that the `schema-id` step starts adds 512 MB while it runs. Port 18321 must be free, or set `CONNECT_PORT`.

`./run.sh fetch` downloads the Avro converter archive 8.4.1 from Confluent Hub (about 12 MB) into `./work`, which is not kept in the repository, checks it against the MD5 checksum that Confluent Hub lists, and unpacks it. The worker loads it from `/kafka/converters`. The old worker does not use it: converter 8.4.1 is built for Java 17 (class file version 61) and that worker runs Java 11, so it uses the Avro converter 7.0.1 that the `quay.io/debezium/connect:1.9.7.Final` image carries in `/kafka/libs`.

## Run it

```bash
./run.sh fetch           # the Avro converter archive 8.4.1, into ./work
./run.sh up              # Kafka 4.3.1, Schema Registry 8.4.1, Kafka Connect 4.3.1; the topics below
./run.sh schemas-enable  # plain JSON with schemas.enable at its default; the fix, and two places where it does nothing
./run.sh envelope        # JSON in the schema and payload envelope with schemas.enable on and off; a third field; schema.content
./run.sh key             # string keys read by the worker's JSON converter; then StringConverter
./run.sh magic-byte      # the Avro converter on JSON values and on string keys; the JSON converter on Avro
./run.sh mixed           # one JSON record among Avro records; then errors.tolerance=all with a dead letter queue
./run.sh registry-url    # schema.registry.url without the value.converter. prefix; then with it
./run.sh subject         # 40401 on a sink (subject name strategy) and on a source (auto.register.schemas=false)
./run.sh schema-id       # 40403: the sink asks a second registry that does not hold the schema ID
./run.sh registry-down   # the registry is stopped while two sinks start, one with errors.tolerance=all
./run.sh down
```

`up` writes the topics every step reads, so run the steps on a fresh `up`, in this order. `registry-down` stops the registry and starts it again, so run it last. `./run.sh all` runs every step from `fetch` to `registry-down`, captures each one under `logs/kafka-connect-<version>/`, writes `connect-log-excerpt.txt` and removes the containers at the end.

Old Kafka Connect. The image has amd64 and arm64 builds, and is slow only when its amd64 build runs under emulation:

```bash
CONNECT_IMAGE=quay.io/debezium/connect:1.9.7.Final ./run.sh all
```

| Topic | Records |
| --- | --- |
| `orders-json` | 3 plain JSON values such as `{"id":1,"item":"book","qty":2}`, no key |
| `orders-envelope` | The same 3 orders in the JSON converter's envelope, `{"schema":{...},"payload":{...}}` |
| `orders-extra` | 1 record in the envelope with a third top-level field, `"source":"web"` |
| `orders-keyed` | The 3 plain JSON values with the string keys `order-1` to `order-3` |
| `orders-avro` | The 3 orders as Avro in the Confluent wire format, with the same string keys, written by `kafka-avro-console-producer` with the subject `orders-avro-value` |
| `orders-mixed` | Avro at offsets 0, 1, 3 and 4, and the plain JSON `{"id":3,"item":"lamp","qty":4}` at offset 2 |
| `orders-rns` | The 3 orders as Avro, written with `value.subject.name.strategy=io.confluent.kafka.serializers.subject.RecordNameStrategy`, so the subject is `lab.Order` |

The Avro schema is the record `lab.Order` with the fields `id` (int), `item` (string) and `qty` (int). All three Avro topics use schema ID 1.

## What the runs showed

Run on 2026-12-14, each version from a fresh `up`. Both runs used `apache/kafka:4.3.1` and `confluentinc/cp-schema-registry:8.4.1`: Schema Registry 8.4.1 on Java 25.0.5.1.

| Run | Worker | Avro converter | Started (UTC) | Took |
| --- | --- | --- | --- | --- |
| `logs/kafka-connect-4.3.1` | `quay.io/debezium/connect:3.7.1.Final`: Kafka Connect 4.3.1, Java 21.0.9, aarch64 | 8.4.1 from Confluent Hub (released 2026-11-10), in `/kafka/converters` | 10:19 | 6 min 30 s |
| `logs/kafka-connect-3.2.0` | `quay.io/debezium/connect:1.9.7.Final`: Kafka Connect 3.2.0, Java 11.0.17, x86_64 under emulation | 7.0.1, from the image's `/kafka/libs` | 10:26 | 9 min 46 s |

"Lines" are the records the file sink wrote. "Group" is the sink's consumer group `connect-<connector name>` as `CURRENT-OFFSET` of `LOG-END-OFFSET`. Each step's file under `logs/` holds the full output, with the worker's `Set up the ... converter` lines for every task.

| Step | What was done | Kafka Connect 4.3.1, converter 8.4.1 | Kafka Connect 3.2.0, converter 7.0.1 |
| --- | --- | --- | --- |
| `up` | Worker, converters, topics and subjects | `GET /connector-plugins?connectorsOnly=false` lists `io.confluent.connect.avro.AvroConverter` with version `null`. Worker properties: `key.converter` and `value.converter` are `JsonConverter`, both with `schemas.enable=true`. 7 topics; 3 subjects, `lab.Order`, `orders-avro-value` and `orders-mixed-value`, all at schema ID 1 | The same converters, every one with version `null` and several listed twice; `kafka-connect-avro-converter-7.0.1.jar` and three client jars in `/kafka/libs`. The same worker settings, topics and subjects |
| `schemas-enable` (a) | `value.converter=JsonConverter` on plain JSON | Task `FAILED`: `DataException: JsonConverter with schemas.enable requires "schema" and "payload" fields and may not contain additional fields. If you are trying to deserialize plain JSON data, set schemas.enable=false in your converter configuration.` 0 lines | Same |
| `schemas-enable` (b) | The same connector with `value.converter.schemas.enable=false` | The task restarted by itself. 3 lines: `{item=book, qty=2, id=1}`, `{item=pen, qty=3, id=2}`, `{item=lamp, qty=4, id=3}` | The task stayed `FAILED` until `POST /connectors/json-default/tasks/0/restart`, then the same 3 lines |
| `schemas-enable` (c) | `value.converter.schemas.enable=false` and no `value.converter` | `FAILED`, the same message. Log: `Set up the value converter class org.apache.kafka.connect.json.JsonConverter for task json-prefix-only-0 using the worker config` | Same |
| `schemas-enable` (d) | `value.converter=JsonConverter` and `schemas.enable=false` without the prefix | `FAILED`, the same message. Log: `... for task json-bare-0 using the connector config` | Same |
| `envelope` (a) | Records in the envelope, `schemas.enable=true` | 3 lines: `Struct{id=1,item=book,qty=2}` and the 2 others | Same |
| `envelope` (b) | Records in the envelope, `schemas.enable=false` | 3 lines holding the whole envelope: `{schema={name=order, optional=false, type=struct, fields=[...]}, payload={item=book, qty=2, id=1}}` | Same |
| `envelope` (c) | The envelope with a third field, `"source":"web"`, `schemas.enable=true` | `FAILED`, the `schemas.enable` message | Same |
| `envelope` (d) | Plain JSON, `schemas.enable=true` and `value.converter.schema.content` | 3 lines: `Struct{id=1,item=book,qty=2}` and the 2 others | `FAILED`, the `schemas.enable` message |
| `key` (a) | String keys `order-1` to `order-3`, the worker's key converter, `errors.log.*` on | `FAILED`: `Converting byte[] to Kafka Connect data failed due to serialization error:`, then `JsonParseException: Unrecognized token 'order': was expecting (JSON String, Number, Array, Object or token 'null', 'true' or 'false')` at `[Source: REDACTED (...); line: 1, column: 1]`. Log: `Executing stage 'KEY_CONVERTER' with class 'org.apache.kafka.connect.json.JsonConverter', where consumed record is {topic='orders-keyed', partition=0, offset=0, ...}` | Same, with the key in the location: `at [Source: (byte[])"order-1"; line: 1, column: 7]` |
| `key` (b) | `key.converter=StringConverter` | The task restarted by itself. 3 lines | After a restart call, 3 lines |
| `magic-byte` | The first bytes of the first value | `orders-json`: `7b 22 69 64 22 3a 31 2c 22 69 74 65 6d 22 3a 22`. `orders-avro`: `00 00 00 00 01 02 08 62 6f 6f 6b 04 0a`, the last byte being the console consumer's line end | Same |
| `magic-byte` (a) | `value.converter=AvroConverter` on plain JSON | `FAILED`: `DataException: Failed to deserialize data for topic orders-json to Avro:`, `SerializationException: Error deserializing schema ID`, `IllegalArgumentException: Unknown magic byte!` | `FAILED`: `DataException: Failed to deserialize data for topic orders-json to Avro:`, `SerializationException: Unknown magic byte!` |
| `magic-byte` (b) | The Avro converter for keys and values on `orders-avro` | `FAILED`, the same lines for `orders-avro`. Log: `Executing stage 'KEY_CONVERTER' with class 'io.confluent.connect.avro.AvroConverter'` | Same, with the 7.0.1 lines |
| `magic-byte` (c) | `key.converter=StringConverter` | The task restarted by itself. 3 lines: `Struct{id=1,item=book,qty=2}` and the 2 others | After a restart call, 3 lines |
| `magic-byte` (d) | The JSON converter on the Avro values | `FAILED`: `Converting byte[] to Kafka Connect data failed due to serialization error:`, `CharConversionException: Invalid UTF-32 character 0x1010862 (above 0x0010ffff) at char #1, byte #7)` | Same |
| `mixed` (a) | The Avro converter on `orders-mixed` | `FAILED`, the `Unknown magic byte!` lines. 0 lines, no committed offset: `Consumer group 'connect-mixed' has no active members.` | Same, with the 7.0.1 lines |
| `mixed` (b) | `errors.tolerance=all` and a dead letter queue | The task restarted by itself. 4 lines, ids 1, 2, 4 and 5; group 5 of 5. `dlq.orders-mixed` holds 1 record: offset 2, stage `VALUE_CONVERTER`, class `io.confluent.connect.avro.AvroConverter`, exception `org.apache.kafka.connect.errors.DataException`, message `Failed to deserialize data for topic orders-mixed to Avro:`, value `{"id":3,"item":"lamp","qty":4}` | After a restart call, the same |
| `registry-url` (a) | `value.converter=AvroConverter`, `schema.registry.url` without the prefix | HTTP 201. Task `FAILED`: `ConfigException: Missing required configuration "schema.registry.url" which has no default value.` Log: `Failed to start task avro-url-0` | Same |
| `registry-url` (b) | `value.converter.schema.registry.url` | The task restarted by itself. 3 lines | After a restart call, 3 lines |
| `subject` (a) | `orders-rns`, under the subject `lab.Order`, read with the default strategy | `FAILED`: `SerializationException: Error retrieving Avro value schema version for id SchemaId{schemaType='AVRO', id=1, guid='null', messageIndexes=null}`, `RestClientException: Subject 'orders-rns-value' not found.; error code: 40401` | `FAILED`: `SerializationException: Error retrieving Avro value schema version for id 1`, the same `RestClientException` |
| `subject` (b) | `value.converter.value.subject.name.strategy=io.confluent.kafka.serializers.subject.RecordNameStrategy` | The task restarted by itself. 3 lines | After a restart call, 3 lines |
| `subject` (c) | A file source, the Avro converter, `value.converter.auto.register.schemas=false` | `FAILED`: `DataException: Failed to serialize Avro data from topic lines-avro:`, `SerializationException: Error retrieving Avro schema"string"`, `RestClientException: Subject 'lines-avro-value' not found.; error code: 40401`. No topic `lines-avro` | The same, with `from topic lines-avro :` |
| `subject` (d) | `"string"` registered under `lines-avro-value`, then a task restart | `{"id":2,"version":1,...}`. `RUNNING`, `lines-avro` holds 3 records | Same |
| `schema-id` (a) | A second registry with 0 subjects | `FAILED`: `SerializationException: Error retrieving Avro value schema for id SchemaId{schemaType='AVRO', id=1, guid='null', messageIndexes=null}`, `RestClientException: Schema 1 not found; error code: 40403` | `FAILED`: `SerializationException: Error retrieving Avro value schema for id 1`, the same `RestClientException` |
| `schema-id` (b) | The first registry | The task restarted by itself. 3 lines | After a restart call, 3 lines |
| `registry-down` (a) | The registry stopped; a new sink on `orders-avro` | `RUNNING`, then `FAILED` 10 s after the connector was created: `NetworkException: Network connection error while deserializing data for topic orders-avro: schema-registry`, `SerializationException: java.net.UnknownHostException: schema-registry`, `UnknownHostException: schema-registry`. 0 lines | `RUNNING` 20 s after the task started, `FAILED` 61 s after the connector was created: `DataException: Failed to deserialize data for topic orders-avro to Avro:`, `SerializationException: Error retrieving Avro value schema for id 1`, `SocketTimeoutException: connect timed out`. 0 lines |
| `registry-down` (b) | The same with `errors.tolerance=all` and a dead letter queue | `RUNNING`, 0 lines, group 3 of 3. `dlq.orders-avro` holds 3 records, with `org.apache.kafka.common.errors.NetworkException` and the message above in their headers | `RUNNING`, 0 lines, group 3 of 3. `dlq.orders-avro` holds 3 records, whose headers name `org.apache.kafka.connect.errors.DataException` and `Failed to deserialize data for topic orders-avro to Avro:`, as for a record in another format |
| `registry-down`, after | The registry started again; (a) restarted; (b) left for 30 s | (a) `RUNNING`, 3 lines. (b) `RUNNING`, 0 lines, group 3 of 3 | After the restart call, (a) `RUNNING`, 3 lines. (b) `RUNNING`, 0 lines, group 3 of 3 |

## Limits of these runs

- One machine, Apple silicon. The 1.9.7.Final image ran under x86 emulation. Its arm64 build was not run here.
- Each Avro converter version ran on one worker only. Converter 8.4.1 is built for Java 17 (class file version 61) and cannot load on the Java 11 worker; converter 7.0.1 came with the older image and was not run on Kafka Connect 4.3.1.
- One Schema Registry version, 8.4.1, for both runs, so the registry's own messages, such as `Subject 'orders-rns-value' not found.`, are those of 8.4.1 in both.
- Avro only. The Protobuf and JSON Schema converters were not run, nor Apicurio's.
- The file sink only. A sink that needs a schema, or that reports its own failures, was not run here.
- Each case ran once per version. The time the task took to fail in `registry-down` depends on how the name lookup fails, and changes from run to run.
- Not run: `use.latest.version`, authentication to the registry, TLS, converters with a registry URL in the worker configuration, `errors.retry.timeout`, replaying a dead letter queue.

## Files

- `docker-compose.yml`: Kafka in KRaft mode, Schema Registry 8.4.1, a second registry under the Compose profile `second-registry`, and a Kafka Connect worker whose image comes from `CONNECT_IMAGE`. The file connector jar of the Kafka distribution and `/kafka/converters` are on the plug-in path. Only the Connect REST port is published; the registry is reached from the worker container.
- `run.sh`: every step above. `sink` builds a file sink configuration with no converter, and each case adds the converter settings it tests.
- `logs/`: the output of the two runs, one folder per Kafka Connect version. `NN-<step>.txt` is the output of one step; `connect-log-excerpt.txt` holds the worker log lines about converters, task failures and exceptions, without stack frames.
