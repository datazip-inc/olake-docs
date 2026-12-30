// @ts-check

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/**
 * Creating a sidebar enables you to:
 * - create an ordered group of docs
 * - render a sidebar for each doc of that group
 * - provide next/previous navigation
 *
 * The sidebars can be generated from the filesystem, or explicitly defined here.
 *
 * Create as many sidebars as you want.
 *
 *
 */
const sectionHeader = (title) => ({
  type: "html",
  value: title,
  className: "navbar__category",
});

const docSidebar = {
  // module.exports = {
  docSidebar: [
    // OVERVIEW
    sectionHeader("GET STARTED"),
    { type: 'doc', id: 'intro', label: 'Overview' },
    {
      type: 'category',
      label: 'Benchmarks',
      items: [
        { type: 'doc', id: 'benchmarks/ingestion', label: 'Ingestion Benchmarks' },
        { type: 'doc', id: 'dmsvsolake', label: 'AWS DMS vs OLake Go' },
        { type: 'doc', id: 'benchmarks/postgres-iceberg-pipeline-comparison', label: 'OLake Go vs Debezium, Flink, Spark' },
      ],
    },
    { type: 'doc', id: 'getting-started/quickstart', label: 'Quickstart' },
    { type: 'doc', id: 'getting-started/creating-first-pipeline', label: 'Configure Your Pipeline' },
    { type: 'doc', id: 'getting-started/playground', label: 'Playground' },

    // INSTALL & CONFIGURE
    sectionHeader("INSTALL & CONFIGURE"),
    {
      type: 'category',
      label: 'Docker Compose (UI)',
      items: [
        { type: 'doc', id: 'install/olake-ui/index', label: 'Docker Compose' },
        { type: 'doc', id: 'install/olake-ui/offline-environments-aws', label: 'Offline Environments (AWS)' },
        { type: 'doc', id: 'install/olake-ui/offline-environments-generic', label: 'Offline Environments (Generic)' },
      ],
    },
    {
      type: 'category',
      label: 'Docker CLI',
      link: { type: 'doc', id: 'install/docker-cli' },
      collapsed: true,
      items: [
        { type: 'doc', id: 'core/configs/streams-migration', label: 'Migrate to Streams v2' },
        { type: 'doc', id: 'core/configs/streams-legacy', label: 'Streams v1 (Legacy)' },
      ],
    },
    {
      type: 'category',
      label: 'Kubernetes/Helm',
      items: [
        { type: 'doc', id: 'install/kubernetes-olake-go-only', label: 'OLake Go Only' },
        { type: 'doc', id: 'install/kubernetes', label: 'OLake Go + Fusion' },
      ],
    },
    {
      type: 'category',
      label: 'GitOps',
      link: { type: 'doc', id: 'install/gitops/index' },
      items: [
        { type: 'doc', id: 'install/gitops/docker', label: 'Docker Compose' },
        { type: 'doc', id: 'install/gitops/kubernetes', label: 'Kubernetes' },
      ],
    },

    // MANAGED OFFERING
    sectionHeader("MANAGED OFFERING"),
    { type: 'doc', id: 'managed-offering/sign-up-and-log-in', label: 'Get started' },
    { type: 'doc', id: 'managed-offering/workspaces', label: 'Workspaces' },
    {
      type: 'category',
      label: 'Users and roles',
      items: [
        { type: 'doc', id: 'managed-offering/users-and-roles/roles-and-permissions', label: 'Roles and permissions' },
        { type: 'doc', id: 'managed-offering/users-and-roles/manage-users', label: 'Manage users' },
      ],
    },
    { type: 'doc', id: 'managed-offering/usage', label: 'Usage' },
    { type: 'doc', id: 'managed-offering/billing', label: 'Billing' },
    { type: 'doc', id: 'managed-offering/settings', label: 'Settings' },

    // MOVE AND MANAGE DATA
    sectionHeader("MOVE AND MANAGE DATA"),
    {
      type: 'category',
      label: 'Sources',
      items: [
        { type: 'doc', id: 'connectors/postgres/index', label: 'PostgreSQL' },
        { type: 'doc', id: 'connectors/mongodb/index', label: 'MongoDB' },
        { type: 'doc', id: 'connectors/mysql/index', label: 'MySQL' },
        { type: 'doc', id: 'connectors/oracle/index', label: 'Oracle' },
        { type: 'doc', id: 'connectors/kafka/index', label: 'Kafka' },
        { type: 'doc', id: 'connectors/db2/index', label: 'DB2 LUW' },
        { type: 'doc', id: 'connectors/s3/index', label: 'S3' },
        { type: 'doc', id: 'connectors/mssql/index', label: 'MSSQL' },
      ],
    },
    {
      type: 'category',
      label: 'Destinations',
      items: [
        {
          type: 'category',
          label: 'Apache Iceberg',
          items: [
            {
              type: 'category',
              label: 'Catalogs',
              items: [
                { type: 'doc', id: 'writers/iceberg/catalog/glue', label: 'AWS Glue' },
                { type: 'doc', id: 'writers/iceberg/catalog/rest', label: 'REST Catalog' },
                { type: 'doc', id: 'writers/iceberg/catalog/jdbc', label: 'JDBC Catalog' },
                { type: 'doc', id: 'writers/iceberg/catalog/hive', label: 'Hive Metastore' },
              ],
            },
            { type: 'doc', id: 'writers/iceberg/partitioning', label: 'Data Partitioning' },
            { type: 'doc', id: 'writers/iceberg/azure', label: 'Iceberg On Azure' },
            { type: 'doc', id: 'writers/iceberg/gcp', label: 'Iceberg on Google Cloud' },
            { type: 'doc', id: 'writers/iceberg/troubleshooting-local', label: 'Troubleshooting & Local Testing' },
          ],
        },
        {
          type: 'category',
          label: 'Parquet Writer',
          items: [
            { type: 'doc', id: 'writers/parquet/config', label: 'Configuration' },
            { type: 'doc', id: 'writers/parquet/permission', label: 'Permissions' },
            { type: 'doc', id: 'writers/parquet/partitioning', label: 'Partitioning' },
            { type: 'doc', id: 'writers/parquet/troubleshoot', label: 'Troubleshooting' },
          ],
        },
      ],
    },
    { type: 'doc', id: 'understanding/terminologies/olake', label: 'Stream Properties' },
    { type: 'doc', id: 'getting-started/job-level-properties', label: 'Job-level Properties' },
    { type: 'doc', id: 'getting-started/alerts-and-notifications', label: 'Alerts & Notifications' },

    // INTEGRATIONS
    {
      type: 'category',
      label: 'Integrations',
      className: 'sidebar-section-category',
      collapsible: true,
      collapsed: true,
      items: [
        { type: 'doc', id: 'integrations/index', label: 'Overview' },
        {
          type: 'category',
          label: 'Snowflake',
          link: { type: 'doc', id: 'integrations/engines/snowflake' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-snowflake', label: 'Postgres to Snowflake' },
            { type: 'doc', id: 'integrations/mysql-to-snowflake', label: 'MySQL to Snowflake' },
            { type: 'doc', id: 'integrations/mongodb-to-snowflake', label: 'MongoDB to Snowflake' },
            { type: 'doc', id: 'integrations/oracle-to-snowflake', label: 'Oracle to Snowflake' },
            { type: 'doc', id: 'integrations/mariadb-to-snowflake', label: 'MariaDB to Snowflake' },
            { type: 'doc', id: 'integrations/kafka-to-snowflake', label: 'Kafka to Snowflake' },
            { type: 'doc', id: 'integrations/s3-to-snowflake', label: 'S3 to Snowflake' },
            { type: 'doc', id: 'integrations/sql-server-to-snowflake', label: 'SQL Server to Snowflake' },
            { type: 'doc', id: 'integrations/db2-to-snowflake', label: 'DB2 to Snowflake' },
          ],
        },
        {
          type: 'category',
          label: 'ClickHouse',
          link: { type: 'doc', id: 'integrations/engines/clickhouse' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-clickhouse', label: 'Postgres to ClickHouse' },
            { type: 'doc', id: 'integrations/mysql-to-clickhouse', label: 'MySQL to ClickHouse' },
            { type: 'doc', id: 'integrations/mongodb-to-clickhouse', label: 'MongoDB to ClickHouse' },
            { type: 'doc', id: 'integrations/sql-server-to-clickhouse', label: 'SQL Server to ClickHouse' },
            { type: 'doc', id: 'integrations/db2-to-clickhouse', label: 'DB2 to ClickHouse' },
            { type: 'doc', id: 'integrations/kafka-to-clickhouse', label: 'Kafka to ClickHouse' },
          ],
        },
        {
          type: 'category',
          label: 'DuckDB',
          link: { type: 'doc', id: 'integrations/engines/duckdb' },
          items: [
            { type: 'doc', id: 'integrations/mysql-to-duckdb', label: 'MySQL to DuckDB' },
            { type: 'doc', id: 'integrations/postgres-to-duckdb', label: 'Postgres to DuckDB' },
          ],
        },
        {
          type: 'category',
          label: 'Amazon Redshift',
          link: { type: 'doc', id: 'integrations/engines/redshift' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-redshift', label: 'Postgres to Redshift' },
            { type: 'doc', id: 'integrations/oracle-to-redshift', label: 'Oracle to Redshift' },
            { type: 'doc', id: 'integrations/kafka-to-redshift', label: 'Kafka to Redshift' },
            { type: 'doc', id: 'integrations/mysql-to-redshift', label: 'MySQL to Redshift' },
            { type: 'doc', id: 'integrations/mongodb-to-redshift', label: 'MongoDB to Redshift' },
            { type: 'doc', id: 'integrations/mariadb-to-redshift', label: 'MariaDB to Redshift' },
            { type: 'doc', id: 'integrations/s3-to-redshift', label: 'S3 to Redshift' },
            { type: 'doc', id: 'integrations/sql-server-to-redshift', label: 'SQL Server to Redshift' },
            { type: 'doc', id: 'integrations/db2-to-redshift', label: 'DB2 to Redshift' },
          ],
        },
        {
          type: 'category',
          label: 'Google BigQuery',
          link: { type: 'doc', id: 'integrations/engines/bigquery' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-bigquery', label: 'Postgres to BigQuery' },
            { type: 'doc', id: 'integrations/oracle-to-bigquery', label: 'Oracle to BigQuery' },
            { type: 'doc', id: 'integrations/mongodb-to-bigquery', label: 'MongoDB to BigQuery' },
            { type: 'doc', id: 'integrations/mysql-to-bigquery', label: 'MySQL to BigQuery' },
            { type: 'doc', id: 'integrations/kafka-to-bigquery', label: 'Kafka to BigQuery' },
            { type: 'doc', id: 'integrations/mariadb-to-bigquery', label: 'MariaDB to BigQuery' },
            { type: 'doc', id: 'integrations/s3-to-bigquery', label: 'S3 to BigQuery' },
            { type: 'doc', id: 'integrations/db2-to-bigquery', label: 'DB2 to BigQuery' },
            { type: 'doc', id: 'integrations/sql-server-to-bigquery', label: 'SQL Server to BigQuery' },
          ],
        },
        {
          type: 'category',
          label: 'Databricks',
          link: { type: 'doc', id: 'integrations/engines/databricks' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-databricks', label: 'Postgres to Databricks' },
            { type: 'doc', id: 'integrations/mysql-to-databricks', label: 'MySQL to Databricks' },
            { type: 'doc', id: 'integrations/mariadb-to-databricks', label: 'MariaDB to Databricks' },
            { type: 'doc', id: 'integrations/mongodb-to-databricks', label: 'MongoDB to Databricks' },
            { type: 'doc', id: 'integrations/oracle-to-databricks', label: 'Oracle to Databricks' },
            { type: 'doc', id: 'integrations/sql-server-to-databricks', label: 'SQL Server to Databricks' },
            { type: 'doc', id: 'integrations/kafka-to-databricks', label: 'Kafka to Databricks' },
            { type: 'doc', id: 'integrations/s3-to-databricks', label: 'S3 to Databricks' },
          ],
        },
        {
          type: 'category',
          label: 'Apache Iceberg',
          link: { type: 'doc', id: 'integrations/engines/iceberg' },
          items: [
            { type: 'doc', id: 'integrations/postgres-to-iceberg', label: 'Postgres to Iceberg' },
            { type: 'doc', id: 'integrations/mysql-to-iceberg', label: 'MySQL to Iceberg' },
            { type: 'doc', id: 'integrations/mongodb-to-iceberg', label: 'MongoDB to Iceberg' },
            { type: 'doc', id: 'integrations/oracle-to-iceberg', label: 'Oracle to Iceberg' },
            { type: 'doc', id: 'integrations/sql-server-to-iceberg', label: 'SQL Server to Iceberg' },
            { type: 'doc', id: 'integrations/kafka-to-iceberg', label: 'Kafka to Iceberg' },
            { type: 'doc', id: 'integrations/postgres-to-aistor', label: 'Postgres to MinIO AIStor' },
          ],
        },
        {
          type: 'category',
          label: 'More query engines',
          collapsed: true,
          items: [
            { type: 'doc', id: 'integrations/engines/athena', label: 'Amazon Athena' },
            { type: 'doc', id: 'integrations/engines/trino', label: 'Trino' },
            { type: 'doc', id: 'integrations/engines/spark', label: 'Apache Spark' },
            { type: 'doc', id: 'integrations/engines/emr', label: 'Spark on Amazon EMR' },
            { type: 'doc', id: 'integrations/engines/dataproc', label: 'Google Cloud Dataproc' },
            { type: 'doc', id: 'integrations/engines/starburst', label: 'Starburst' },
            { type: 'doc', id: 'integrations/engines/presto', label: 'Presto' },
            { type: 'doc', id: 'integrations/engines/doris', label: 'Apache Doris' },
            { type: 'doc', id: 'integrations/engines/starrocks', label: 'StarRocks' },
            { type: 'doc', id: 'integrations/engines/fabric', label: 'Microsoft Fabric' },
          ],
        },
        {
          type: 'category',
          label: 'Catalogs',
          collapsed: true,
          items: [
            { type: 'doc', id: 'integrations/catalogs/glue', label: 'AWS Glue' },
            { type: 'doc', id: 'integrations/catalogs/polaris', label: 'Apache Polaris' },
            { type: 'doc', id: 'integrations/catalogs/lakekeeper', label: 'Lakekeeper' },
            { type: 'doc', id: 'integrations/catalogs/horizon', label: 'Snowflake Horizon' },
            { type: 'doc', id: 'integrations/catalogs/unity', label: 'Unity Catalog' },
            { type: 'doc', id: 'integrations/catalogs/biglake', label: 'BigLake' },
            { type: 'doc', id: 'integrations/catalogs/s3tables', label: 'Amazon S3 Tables' },
            { type: 'doc', id: 'integrations/catalogs/aistor', label: 'MinIO AIStor Tables' },
          ],
        },
      ],
    },
    // MONITORING AND OBSERVABILITY
    sectionHeader("MONITORING AND OBSERVABILITY"),
    { type: 'doc', id: 'monitoring-and-observability/metrics', label: 'Prometheus Integration' },

    // CORE CONCEPTS
    sectionHeader("CORE CONCEPTS"),
    { type: 'doc', id: 'core/architecture', label: 'Core Architecture' },
    { type: 'doc', id: 'understanding/compatibility-catalogs', label: 'Catalog Compatibility' },
    { type: 'doc', id: 'understanding/compatibility-engines', label: 'Query Engine Compatibility' },
    { type: 'doc', id: 'understanding/terminologies/general', label: 'Terminologies' },
    { type: 'doc', id: 'features/schema', label: 'Schema Evolution' },
    { type: 'doc', id: 'core/use-cases', label: 'Use Cases' },
    
    // API REFERENCE
    sectionHeader("API DOCUMENTATION"),
    {
      type: 'doc',
      label: 'OLake UI API',
      id: 'api/olake-ui-api',
    },
    
    // Community
    sectionHeader("COMMUNITY"),
    'community/contributing',
    {
      type: 'category',
      label: 'Development environment',
      items: [
        {
          type: 'doc',
          id: 'community/setting-up-a-dev-env',
          label: 'Setting up a development environment',
        },
        'community/learning-modules',
      ],
    },
    'community/commands-and-flags',
    'community/issues-and-prs',
    'community/code-of-conduct',
    'community/channels',

    // RELEASE NOTES
    sectionHeader("RELEASE NOTES"),
    'release/ingestion/overview',
    {
      type: 'category',
      label: 'Versions',
      items: [
        'release/ingestion/v1.2.0',
        'release/ingestion/v1.1.0',
        'release/ingestion/v1.0.0',
        'release/ingestion/v0.12.0',
        'release/ingestion/v0.11.0',
        'release/ingestion/v0.10.0',
        'release/ingestion/v0.9.0',
        'release/ingestion/v0.8.0',
        'release/ingestion/v0.7.0',
        'release/ingestion/v0.6.0',
        'release/ingestion/v0.5.0',
        'release/ingestion/v0.4.0',
        'release/ingestion/v0.3.17',
        'release/ingestion/v0.3.14',
        'release/ingestion/v0.3.9-v0.3.11',
        'release/ingestion/v0.3.5',
        'release/ingestion/v0.2.10',
        'release/ingestion/v0.2.8',
        'release/ingestion/v0.2.5-v0.2.7',
        'release/ingestion/v0.2.2-v0.2.4',
        'release/ingestion/v0.2.0-v0.2.1',
        'release/ingestion/v0.1.9-v0.1.11',
        'release/ingestion/v0.1.6-v0.1.8',
        'release/ingestion/v0.1.2-v0.1.5',
        'release/ingestion/v0.1.0-v0.1.1',
      ],
    },
  ],
};

// ─── FUSION SIDEBAR ────────────────────────────────────────────────────────────
const fusionDocSidebar = {
  fusionDocSidebar: [

    // GET STARTED
    sectionHeader("GET STARTED"),
    { type: 'doc', id: 'fusion/getting-started/overview', label: 'Overview' },
    { type: 'doc', id: 'fusion/getting-started/compaction', label: 'Benchmarks' },
    { type: 'doc', id: 'fusion/getting-started/quickstart', label: 'Quickstart' },
    { type: 'doc', id: 'fusion/getting-started/configure-first-compaction', label: 'Configure Your First Compaction' },

    // INSTALL & CONFIGURE
    sectionHeader("INSTALL & CONFIGURE"),
    {
      type: 'category',
      label: 'Docker Compose (UI)',
      items: [
        { type: 'doc', id: 'fusion/install/olake-ui/index', label: 'Docker Compose' },
        { type: 'doc', id: 'fusion/install/olake-ui/offline-environments-aws', label: 'Offline Environments (AWS)' },
        { type: 'doc', id: 'fusion/install/olake-ui/offline-environments-generic', label: 'Offline Environments (Generic)' },
      ],
    },
    {
      type: 'category',
      label: 'Kubernetes/Helm',
      items: [
        { type: 'doc', id: 'fusion/install/kubernetes-fusion-only', label: 'Fusion Only' },
        { type: 'doc', id: 'fusion/install/kubernetes-compaction', label: 'Fusion + OLake Go' },
      ],
    },

    // MAINTENANCE
    sectionHeader("MAINTENANCE"),
    { type: 'doc', id: 'fusion/maintenance/catalogs', label: 'Catalogs' },
    {
      type: 'category',
      label: 'Compaction',
      items: [
        { type: 'doc', id: 'fusion/compaction/types-of-compaction', label: 'Types of Compaction' },
        { type: 'doc',  id: 'fusion/compaction/configuration', label: 'Configuration' },
      ],
    },
    { type: 'doc', id: 'fusion/cleanup/configuration', label: 'Cleanup' },
    { type: 'doc', id: 'fusion/maintenance/runs-and-logs', label: 'Runs & Logs' },
    { type: 'doc', id: 'fusion/maintenance/metrics', label: 'Metrics' },
    {
      type: 'category',
      label: 'Troubleshooting',
      items: [
        { type: 'doc', id: 'fusion/maintenance/troubleshooting/out-of-memory', label: 'Out of Memory' },
      ],
    },

    // CORE CONCEPTS
    sectionHeader("CORE CONCEPTS"),
    { type: 'doc', id: 'fusion/core/architecture', label: 'Architecture' },
    { type: 'doc', id: 'fusion/core/compatibility/query-engines', label: 'Query Engines' },
    { type: 'doc', id: 'fusion/core/terminologies', label: 'Terminologies' },
    { type: 'doc', id: 'fusion/core/use-cases', label: 'Use Cases' },

    // COMMUNITY
    sectionHeader("COMMUNITY"),
    { type: 'doc', id: 'fusion/community/contributing', label: 'Contributing' },
    { type: 'doc', id: 'fusion/community/issues-and-prs', label: 'How to Raise a PR' },
    { type: 'doc', id: 'fusion/community/code-of-conduct', label: 'Code of Conduct' },
    { type: 'doc', id: 'fusion/community/channels', label: 'Channels' },

    // RELEASE NOTES
    sectionHeader("RELEASE NOTES"),
    'fusion/release/maintenance/overview',
    {
      type: 'category',
      label: 'Versions',
      items: [
        'fusion/release/maintenance/v0.2.0',
        'fusion/release/maintenance/v0.1.0',
      ],
    },
  ],
};

// ─── INTEGRATIONS SIDEBAR ──────────────────────────────────────────────────────
// One category per query engine, built from src/data/integrations/pairs.ts so a new pair shows
// up as soon as its status is `live`. Draft pages stay `unlisted` and out of the sidebar.

// ─── RUNBOOKS SIDEBAR ──────────────────────────────────────────────────────────
// Set-up and operations guides backed by a reproduced failure (labs/runbooks). One category per
// family. A page stays `unlisted` and out of the sidebar until scripts/runbooks/check.mjs passes
// with a reviewer set.
const runbooksSidebar = {
  runbooksSidebar: [
    { type: 'doc', id: 'runbooks/index', label: 'Overview' },
    {
      type: 'category',
      label: 'PostgreSQL',
      collapsed: false,
      items: [
        { type: 'doc', id: 'runbooks/postgres/replication-slot-filling-disk', label: 'Replication slot filling the disk' },
        { type: 'doc', id: 'runbooks/postgres/enable-logical-replication', label: 'Enable logical replication' },
        { type: 'doc', id: 'runbooks/postgres/replica-identity-toast-columns', label: 'REPLICA IDENTITY and TOAST columns' },
        { type: 'doc', id: 'runbooks/postgres/replication-slot-errors', label: 'Replication slot errors' }
      ]
    },
    {
      type: 'category',
      label: 'MySQL',
      collapsed: false,
      items: [{ type: 'doc', id: 'runbooks/mysql/binlog-retention-error-1236', label: 'Binlog retention and error 1236' }]
    },
    {
      type: 'category',
      label: 'SQL Server',
      collapsed: false,
      items: [{ type: 'doc', id: 'runbooks/sql-server/enable-cdc-change-tables-empty', label: 'Enable CDC and fix empty change tables' }]
    },
    {
      type: 'category',
      label: 'Debezium',
      collapsed: false,
      items: [
        { type: 'doc', id: 'runbooks/debezium/connector-running-captures-nothing', label: 'Running but captures nothing' },
        { type: 'doc', id: 'runbooks/debezium/schema-history-topic-missing', label: 'Schema history topic missing' },
        { type: 'doc', id: 'runbooks/debezium/add-table-incremental-snapshot', label: 'Add a table to a running connector' }
      ]
    },
    {
      type: 'category',
      label: 'Kafka Connect',
      collapsed: false,
      items: [
        { type: 'doc', id: 'runbooks/kafka-connect/connector-class-not-found', label: 'Connector class not found' },
        { type: 'doc', id: 'runbooks/kafka-connect/task-failed-will-not-recover', label: 'Task failed, will not recover' },
        { type: 'doc', id: 'runbooks/kafka-connect/s3-sink-no-files-small-files', label: 'S3 sink: no files or small files' },
        { type: 'doc', id: 'runbooks/kafka-connect/converter-errors-schemas-enable-magic-byte', label: 'Converter errors' }
      ]
    },
    {
      type: 'category',
      label: 'Flink',
      collapsed: false,
      items: [{ type: 'doc', id: 'runbooks/flink/flink-cdc-version-conflicts', label: 'Flink CDC version conflicts' }]
    },
    {
      type: 'category',
      label: 'Airbyte',
      collapsed: false,
      items: [{ type: 'doc', id: 'runbooks/airbyte/docker-compose-to-abctl', label: 'Docker Compose to abctl' }]
    },
    {
      type: 'category',
      label: 'AWS DMS',
      collapsed: false,
      items: [{ type: 'doc', id: 'runbooks/aws-dms/cdc-limitations-latency', label: 'CDC limitations and latency' }]
    },
    {
      type: 'category',
      label: 'Apache Iceberg',
      collapsed: false,
      link: { type: 'doc', id: 'runbooks/iceberg/index' },
      items: [
        { type: 'doc', id: 'runbooks/iceberg/schema-evolution-errors', label: 'Schema evolution errors' },
        { type: 'doc', id: 'runbooks/iceberg/partition-evolution-errors', label: 'Partition evolution errors' },
        { type: 'doc', id: 'runbooks/iceberg/compaction-rewrite-data-files-rewrites-nothing', label: 'Compaction rewrites nothing' },
        { type: 'doc', id: 'runbooks/iceberg/expire-snapshots-remove-orphan-files', label: 'Storage not reclaimed' },
        { type: 'doc', id: 'runbooks/iceberg/spark-cannot-find-iceberg', label: 'Spark cannot find Iceberg' },
        { type: 'doc', id: 'runbooks/iceberg/deletion-vectors-delete-files-by-engine', label: 'Delete files by engine' }
      ]
    }
  ]
};

export default { ...docSidebar, ...fusionDocSidebar, ...runbooksSidebar };