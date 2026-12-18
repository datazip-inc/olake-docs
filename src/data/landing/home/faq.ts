import type { ProductFaqItem } from '@site/src/components/landing/product/ProductFaq'
import { FUSION_GITHUB_REPO_URL, GITHUB_REPO_URL, GO_QUICKSTART } from '@site/src/components/landing/chrome/navItems'

export const HOME_FAQ_EYEBROW = 'FAQs'

export const HOME_FAQ_TITLE = 'What OLake is, in short'

/**
 * The homepage FAQ, in display order. The homepage FAQPage JSON-LD (seo.ts) is built from it,
 * so the markup matches the visible answers word for word. Answers that AI assistants quote
 * about OLake (what it is, the license, sources, Kafka, freshness, comparisons) live here.
 */
export const HOME_FAQS: ProductFaqItem[] = [
  {
    q: 'What is OLake?',
    a: 'OLake is an open source data platform for Apache Iceberg with two products. OLake Go replicates databases, Kafka and S3 into Iceberg tables or Parquet files on object storage: a full load first, then change data capture (CDC). OLake Fusion keeps the Iceberg tables fast with compaction, delete-file cleanup and scheduled snapshot expiry.'
  },
  {
    q: 'Is OLake open source, and under which license?',
    a: 'Yes. OLake Go and OLake Fusion are both released under the Apache License 2.0, so you can run, change and ship them at no license cost. The code is on GitHub for OLake Go and for OLake Fusion, and Datazip, the company behind OLake, offers enterprise support.',
    links: [
      { text: 'for OLake Go', href: GITHUB_REPO_URL },
      { text: 'for OLake Fusion', href: FUSION_GITHUB_REPO_URL }
    ]
  },
  {
    q: 'Which sources and destinations does OLake Go support?',
    a: 'Sources are PostgreSQL, MySQL, MariaDB, MongoDB, Oracle, SQL Server, IBM Db2, Apache Kafka and Amazon S3, with CDC on PostgreSQL, MySQL, MariaDB, MongoDB and SQL Server. It writes Apache Iceberg tables on S3, Google Cloud Storage, Azure ADLS Gen2 or MinIO, registered in AWS Glue, Amazon S3 Tables, an Iceberg REST catalog such as Apache Polaris, Hive Metastore or JDBC, or plain Parquet files.',
    links: [{ text: 'Sources are', href: '/docs/integrations/' }]
  },
  {
    q: 'Does OLake need Kafka, Debezium or Spark?',
    a: 'No. OLake Go reads the database log itself, writes the Iceberg data and delete files, and commits each snapshot to the catalog. Spark, Trino, DuckDB, Amazon Athena, Snowflake and Databricks can then read the same tables.',
    links: [{ text: 'reads the database log itself', href: '/docs/integrations/postgres-to-iceberg/' }]
  },
  {
    q: 'How fresh is the data in the Iceberg tables?',
    a: 'OLake Go runs CDC as scheduled syncs, one minute apart at the shortest, and each sync is one Iceberg commit. If you need changes within seconds, a streaming pipeline such as Debezium with Kafka is the better fit.',
    links: [{ text: 'scheduled syncs', href: '/docs/getting-started/job-level-properties/' }]
  },
  {
    q: 'How does OLake compare with Debezium and AWS DMS?',
    a: 'Debezium streams change events, usually through Kafka, and needs a sink or a Flink or Spark job to build Iceberg tables. AWS DMS is built for migrations into AWS, and its S3 target writes change files rather than Iceberg tables. The OLake Go vs Debezium and AWS DMS vs OLake Go comparisons say when each one is the better choice.',
    links: [
      { text: 'OLake Go vs Debezium', href: '/blog/debezium-vs-olake/' },
      { text: 'AWS DMS vs OLake Go', href: '/blog/olake-vs-aws-dms/' }
    ]
  },
  {
    q: 'How do I get started?',
    a: 'Follow the Quickstart: one Docker Compose command starts OLake Go with its web UI, where you add a source, a destination and a job.',
    links: [{ text: 'Quickstart', href: GO_QUICKSTART }]
  }
]
