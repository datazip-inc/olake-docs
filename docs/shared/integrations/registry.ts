/**
 * Static import map for the shared blocks used by the integration pages. MDX must be imported
 * statically, so every partial is listed here; `<Partial id="..." />` looks the id up at render
 * time and the check script verifies that every id a page uses exists.
 *
 * Partials have no front matter and no H1. They may read props (`{props.engine}`).
 */
import type { ComponentType } from 'react'

import PostgresPrereqs from './sources/postgres/Prereqs.mdx'
import PostgresConnect from './sources/postgres/Connect.mdx'
import MysqlPrereqs from './sources/mysql/Prereqs.mdx'
import MysqlConnect from './sources/mysql/Connect.mdx'
import MongodbPrereqs from './sources/mongodb/Prereqs.mdx'
import MongodbConnect from './sources/mongodb/Connect.mdx'
import OraclePrereqs from './sources/oracle/Prereqs.mdx'
import OracleConnect from './sources/oracle/Connect.mdx'
import MssqlPrereqs from './sources/mssql/Prereqs.mdx'
import MssqlConnect from './sources/mssql/Connect.mdx'
import KafkaPrereqs from './sources/kafka/Prereqs.mdx'
import KafkaConnect from './sources/kafka/Connect.mdx'
import S3Prereqs from './sources/s3/Prereqs.mdx'
import S3Connect from './sources/s3/Connect.mdx'
import Db2Prereqs from './sources/db2/Prereqs.mdx'
import Db2Connect from './sources/db2/Connect.mdx'
import PostgresDecimals from './sources/postgres/Decimals.mdx'
import MysqlDecimals from './sources/mysql/Decimals.mdx'
import OracleDecimals from './sources/oracle/Decimals.mdx'
import MssqlDecimals from './sources/mssql/Decimals.mdx'
import Db2Decimals from './sources/db2/Decimals.mdx'

import HorizonSetup from './catalogs/horizon/Setup.mdx'
import HorizonWriter from './catalogs/horizon/Writer.mdx'
import GlueSetup from './catalogs/glue/Setup.mdx'
import GlueWriter from './catalogs/glue/Writer.mdx'
import PolarisSetup from './catalogs/polaris/Setup.mdx'
import PolarisWriter from './catalogs/polaris/Writer.mdx'
import S3TablesSetup from './catalogs/s3tables/Setup.mdx'
import S3TablesWriter from './catalogs/s3tables/Writer.mdx'

import CreateJob from './jobs/CreateJob.mdx'

import SnowflakeQueryHorizon from './engines/snowflake/Query-horizon.mdx'
import SnowflakeQueryGlue from './engines/snowflake/Query-glue.mdx'
import SparkConnectHorizon from './engines/spark/Connect-horizon.mdx'
import DuckdbConnectHorizon from './engines/duckdb/Connect-horizon.mdx'
import DuckdbConnectPolaris from './engines/duckdb/Connect-polaris.mdx'
import DuckdbQueryPolaris from './engines/duckdb/Query-polaris.mdx'
import TrinoConnectPolaris from './engines/trino/Connect-polaris.mdx'
import SparkConnectPolaris from './engines/spark/Connect-polaris.mdx'
import ClickhouseQueryPolaris from './engines/clickhouse/Query-polaris.mdx'
import AistorSetup from './catalogs/aistor/Setup.mdx'
import AistorWriter from './catalogs/aistor/Writer.mdx'
import DuckdbConnectAistor from './engines/duckdb/Connect-aistor.mdx'
import TrinoConnectAistor from './engines/trino/Connect-aistor.mdx'
import SparkConnectAistor from './engines/spark/Connect-aistor.mdx'
import RedshiftQueryGlue from './engines/redshift/Query-glue.mdx'
import AthenaConnectGlue from './engines/athena/Connect-glue.mdx'
import DuckdbConnectGlue from './engines/duckdb/Connect-glue.mdx'
import DuckdbConnectS3Tables from './engines/duckdb/Connect-s3tables.mdx'
import BiglakeSetup from './catalogs/biglake/Setup.mdx'
import BiglakeWriter from './catalogs/biglake/Writer.mdx'
import BigqueryQueryBiglake from './engines/bigquery/Query-biglake.mdx'
import DuckdbConnectBiglake from './engines/duckdb/Connect-biglake.mdx'
import SparkConnectBiglake from './engines/spark/Connect-biglake.mdx'
import UnitySetup from './catalogs/unity/Setup.mdx'
import UnityWriter from './catalogs/unity/Writer.mdx'
import DatabricksQueryUnity from './engines/databricks/Query-unity.mdx'
import DuckdbConnectUnity from './engines/duckdb/Connect-unity.mdx'
import SparkConnectUnity from './engines/spark/Connect-unity.mdx'

import LakekeeperQuick from './catalogs/lakekeeper/Quick.mdx'
import NessieQuick from './catalogs/nessie/Quick.mdx'
import HiveQuick from './catalogs/hive/Quick.mdx'
import JdbcQuick from './catalogs/jdbc/Quick.mdx'
import RestQuick from './catalogs/rest/Quick.mdx'
import BiglakeQuick from './catalogs/biglake/Quick.mdx'
import AistorQuick from './catalogs/aistor/Quick.mdx'
import UnityQuick from './catalogs/unity/Quick.mdx'
import HorizonQuick from './catalogs/horizon/Quick.mdx'

export const PARTIALS = {
  'sources/postgres/prereqs': PostgresPrereqs,
  'sources/postgres/connect': PostgresConnect,
  'sources/mysql/prereqs': MysqlPrereqs,
  'sources/mysql/connect': MysqlConnect,
  'sources/mariadb/prereqs': MysqlPrereqs,
  'sources/mariadb/connect': MysqlConnect,
  'sources/mongodb/prereqs': MongodbPrereqs,
  'sources/mongodb/connect': MongodbConnect,
  'sources/oracle/prereqs': OraclePrereqs,
  'sources/oracle/connect': OracleConnect,
  'sources/mssql/prereqs': MssqlPrereqs,
  'sources/mssql/connect': MssqlConnect,
  'sources/kafka/prereqs': KafkaPrereqs,
  'sources/kafka/connect': KafkaConnect,
  'sources/s3/prereqs': S3Prereqs,
  'sources/s3/connect': S3Connect,
  'sources/db2/prereqs': Db2Prereqs,
  'sources/db2/connect': Db2Connect,
  'sources/postgres/decimals': PostgresDecimals,
  'sources/mysql/decimals': MysqlDecimals,
  'sources/mariadb/decimals': MysqlDecimals,
  'sources/oracle/decimals': OracleDecimals,
  'sources/mssql/decimals': MssqlDecimals,
  'sources/db2/decimals': Db2Decimals,
  'catalogs/horizon/setup': HorizonSetup,
  'catalogs/horizon/writer': HorizonWriter,
  'catalogs/glue/setup': GlueSetup,
  'catalogs/glue/writer': GlueWriter,
  'catalogs/polaris/setup': PolarisSetup,
  'catalogs/polaris/writer': PolarisWriter,
  'catalogs/s3tables/setup': S3TablesSetup,
  'catalogs/s3tables/writer': S3TablesWriter,
  'jobs/create': CreateJob,
  'engines/snowflake/query-horizon': SnowflakeQueryHorizon,
  'engines/snowflake/query-glue': SnowflakeQueryGlue,
  'engines/spark/connect-horizon': SparkConnectHorizon,
  'engines/duckdb/connect-horizon': DuckdbConnectHorizon,
  'engines/duckdb/connect-polaris': DuckdbConnectPolaris,
  'engines/duckdb/query-polaris': DuckdbQueryPolaris,
  'engines/trino/connect-polaris': TrinoConnectPolaris,
  'engines/spark/connect-polaris': SparkConnectPolaris,
  'engines/clickhouse/query-polaris': ClickhouseQueryPolaris,
  'catalogs/aistor/setup': AistorSetup,
  'catalogs/aistor/writer': AistorWriter,
  'engines/duckdb/connect-aistor': DuckdbConnectAistor,
  'engines/trino/connect-aistor': TrinoConnectAistor,
  'engines/spark/connect-aistor': SparkConnectAistor,
  'engines/redshift/query-glue': RedshiftQueryGlue,
  'engines/athena/connect-glue': AthenaConnectGlue,
  'engines/duckdb/connect-glue': DuckdbConnectGlue,
  'engines/duckdb/connect-s3tables': DuckdbConnectS3Tables,
  'catalogs/biglake/setup': BiglakeSetup,
  'catalogs/biglake/writer': BiglakeWriter,
  'engines/bigquery/query-biglake': BigqueryQueryBiglake,
  'engines/duckdb/connect-biglake': DuckdbConnectBiglake,
  'engines/spark/connect-biglake': SparkConnectBiglake,
  'catalogs/unity/setup': UnitySetup,
  'catalogs/unity/writer': UnityWriter,
  'engines/databricks/query-unity': DatabricksQueryUnity,
  'engines/duckdb/connect-unity': DuckdbConnectUnity,
  'engines/spark/connect-unity': SparkConnectUnity,
  'catalogs/lakekeeper/quick': LakekeeperQuick,
  'catalogs/nessie/quick': NessieQuick,
  'catalogs/hive/quick': HiveQuick,
  'catalogs/jdbc/quick': JdbcQuick,
  'catalogs/rest/quick': RestQuick,
  'catalogs/biglake/quick': BiglakeQuick,
  'catalogs/aistor/quick': AistorQuick,
  'catalogs/unity/quick': UnityQuick,
  'catalogs/horizon/quick': HorizonQuick
} satisfies Record<string, ComponentType<Record<string, unknown>>>

export type PartialId = keyof typeof PARTIALS
