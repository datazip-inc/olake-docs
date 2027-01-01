import { HOSTS } from './webinarHosts'

export type Host = (typeof HOSTS)[keyof typeof HOSTS]

export type WebinarKind = 'webinar' | 'meetup'

export interface WebinarEntry {
  id: string
  kind: WebinarKind
  title: string
  subtitle: string
  route: string
  img: string
  alt: string
  status: string
  button: string
  CTA: string
  date: string
  overviewDate?: string
  videoId?: string
  hosts?: (keyof typeof HOSTS)[]
}

export const WEBINARS: WebinarEntry[] = [
  {
    "id": "w-15-iceberg-for-beginners-minio",
    "kind": "webinar",
    "title": "Apache Iceberg for Beginners: Build a Lakehouse Anywhere ft. MinIO",
    "subtitle": "Brenna Buuck, Developer Evangelist at MinIO, explains what a data lakehouse is, how Apache Iceberg tables, metadata and the REST catalog work, what is new in Iceberg v3, and how to run a high-performance Iceberg lakehouse on cloud, on-prem or hybrid infrastructure.",
    "route": "/webinar/w-15-iceberg-for-beginners-minio",
    "img": "/img/webinars/w-15-iceberg-for-beginners-minio.webp",
    "alt": "Apache Iceberg for Beginners: Build a Lakehouse Anywhere ft. MinIO",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "22 September 2026",
    "overviewDate": "September 22, 2026",
    "videoId": "ayoF9cu1ji0",
    "hosts": [
      "BRENNA_BUUCK"
    ]
  },
  {
    "id": "w-14-iceberg-for-agents",
    "kind": "webinar",
    "title": "Iceberg for Agents: Building AI-Ready Data Pipelines",
    "subtitle": "AI agents fail in production because they're overwhelmed with data but starved for context. LLM models aren't the problem. The bottleneck is the data stack: fragmented silos, inconsistent definitions, and logic hidden in tribal knowledge. In this session, Andrew Madsen shows how Apache Iceberg becomes the backbone of AI-ready pipelines, elevating your implementation from a storage format to a live context layer that powers structured RAG, schema-aware agents, and autonomous reasoning.",
    "route": "/webinar/w-14-iceberg-for-agents",
    "img": "/img/webinars/w-14-iceberg-for-agents.webp",
    "alt": "Iceberg for Agents: Building AI-Ready Data Pipelines",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "8 January 2026",
    "overviewDate": "January 8, 2026",
    "videoId": "duOEjA8P2Qo",
    "hosts": [
      "ANDREW_MADSON",
      "HARSHA_KALBALIA"
    ]
  },
  {
    "id": "w-13-fireside-chat-iceberg-ctos",
    "kind": "webinar",
    "title": "Fireside Chat: Apache Iceberg in Production",
    "subtitle": "Join Jacopo Tagliabue (Co-founder/CTO, Bauplan) and Shubham Satish Baldava (CTO, OLake) for a candid discussion on how Apache Iceberg is reshaping data engineering—from CDC pipelines and branching strategies to deletion vectors and REST catalogs.",
    "route": "/webinar/w-13-fireside-chat-iceberg-ctos",
    "img": "/img/webinars/w-13-fireside-chat-placeholder.webp",
    "alt": "Fireside Chat: Apache Iceberg in Production",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "30 October 2025",
    "overviewDate": "October 30, 2025",
    "videoId": "XOVkaY5MmiQ",
    "hosts": [
      "JACOPO_TAGLIABUE",
      "SHUBHAM_SATISH_BALDAVA"
    ]
  },
  {
    "id": "w-12-apache-iceberg-polaris-catalog",
    "kind": "webinar",
    "title": "Apache Iceberg + Polaris: Breaking Catalog Vendor Lock-in",
    "subtitle": "This session explores the evolution of metadata catalogs in the lakehouse era, the challenges organizations face with traditional solutions, and why open catalog standards are critical for interoperability. Featuring Apache Polaris, an Iceberg-native, open catalog designed to eliminate vendor lock-in.",
    "route": "/webinar/w-12-apache-iceberg-polaris-catalog",
    "img": "/img/webinars/w-12-alex-merced-polaris.webp",
    "alt": "Apache Iceberg + Polaris: Breaking Catalog Vendor Lock-in",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "9 October 2025",
    "overviewDate": "October 9, 2025",
    "videoId": "dXy09gmo5O0",
    "hosts": [
      "ALEX_MERCED",
      "AKSHAY_KUMAR_SHARMA"
    ]
  },
  {
    "id": "w-11-mastering-iceberg-maintenance",
    "kind": "webinar",
    "title": "Mastering Iceberg Maintenance: From Compaction to Cost Optimization",
    "subtitle": "Apache Iceberg has quickly become the backbone of modern data lakes, but maintaining tables efficiently is just as critical as building them. This session dives into the art of Iceberg table maintenance, from compaction strategies to metadata cleanup, with a focus on balancing query performance and compute cost.",
    "route": "/webinar/w-11-mastering-iceberg-maintenance",
    "img": "/img/webinars/w-11-mastering-iceberg-maintenance.webp",
    "alt": "Mastering Iceberg Maintenance: From Compaction to Cost Optimization",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "September 2025",
    "overviewDate": "September 2025",
    "videoId": "cB-fgNDPGJs",
    "hosts": [
      "AMIT_GILAD",
      "AKSHAY_KUMAR_SHARMA"
    ]
  },
  {
    "id": "w-10-deep-dive-on-catalogs",
    "kind": "webinar",
    "title": "Deep Dive on Catalogs: Apache Iceberg Catalog Landscape & Performance Analysis",
    "subtitle": "As Apache Iceberg continues its rapid evolution and the catalog ecosystem expands, data engineers must make pivotal decisions about metadata management that directly influence query performance, costs, and operational complexity.",
    "route": "/webinar/w-10-deep-dive-on-catalogs",
    "img": "/img/webinars/w-10-catalogs-deep-dive.webp",
    "alt": "Deep Dive on Catalogs: Apache Iceberg Catalog Landscape & Performance Analysis",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "4 September 2025",
    "overviewDate": "September 4, 2025",
    "videoId": "0MejdgCax3w",
    "hosts": [
      "ARSHAM_ESLAMI",
      "AKSHAY_KUMAR_SHARMA"
    ]
  },
  {
    "id": "w-9-clickhouse-iceberg-workshop",
    "kind": "webinar",
    "title": "ClickHouse Iceberg Workshop: Unified Lakehouse Architectures",
    "subtitle": "Join us for a comprehensive technical workshop exploring ClickHouse's experimental Iceberg support and how open table formats are revolutionizing data engineering workflows.",
    "route": "/webinar/w-9-clickhouse-iceberg-workshop",
    "img": "/img/webinars/w-9-clickhouse-iceberg-write.webp",
    "alt": "ClickHouse Iceberg Workshop: Unified Lakehouse Architectures",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "28 August 2025",
    "overviewDate": "August 28, 2025",
    "videoId": "G4egXodf4DM",
    "hosts": [
      "SHIVJI_KUMAR_JHA",
      "SAURABH_KUMAR_OJHA",
      "AKSHAY_KUMAR_SHARMA"
    ]
  },
  {
    "id": "/event/olake-v0-launch",
    "kind": "webinar",
    "title": "Fastest Apache Iceberg Native CDC: Introducing OLake",
    "subtitle": "Introducing OLake v0.",
    "route": "/event/olake-v0-launch",
    "img": "/img/events/olake-v0-launch-cover.webp",
    "alt": "Fastest Apache Iceberg Native CDC: Introducing OLake",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "26 June 2025"
  },
  {
    "id": "w-8-distributed-stream-processing-in-practice",
    "kind": "webinar",
    "title": "Distributed Stream Processing in Practice [Scalable, Real-time Data Pipelines]",
    "subtitle": "This technical session examines real-world challenges and patterns in building distributed stream processing systems. We focus on scalability, fault tolerance, and latency trade-offs through a concrete case study, using specific frameworks like Apache Storm as supporting tools to illustrate production concepts",
    "route": "/webinar/w-8-distributed-stream-processing-in-practice",
    "img": "/img/webinars/w-8-distributed-stream-processing-in-practice-cover.webp",
    "alt": "Distributed Stream Processing in Practice [Scalable, Real-time Data Pipelines",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "19 June 2025",
    "overviewDate": "June 19, 2025",
    "videoId": "urLdGYaMadM",
    "hosts": [
      "HARSHA_KALBALIA",
      "HASAN_GEREN"
    ]
  },
  {
    "id": "/event/prestocon-day-2025",
    "kind": "webinar",
    "title": "From Source to Presto: Developer Playground for Fast Analytics",
    "subtitle": "This talk introduces a lightweight developer playground that demonstrates how to ingest change data from a transactional database (like Postgres or MySQL), register it via an open-source REST catalog (e.g., Polaris or LakeKeeper), and instantly make it queryable in Presto. The demo will walk through the setup, tools, and real-time experience of how quickly one can go from source data to interactive Presto queries using open standards and pluggable components. Ideal for developers and data engineers exploring modern lakehouse and federated query patterns",
    "route": "/event/prestocon-day-2025",
    "img": "/img/events/prestocon-day-2025-cover.webp",
    "alt": "From Source to Presto: Developer Playground for Fast Analytics",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "17 June 2025"
  },
  {
    "id": "w-7-demystifying-lakehouse-architecture",
    "kind": "webinar",
    "title": "Demystifying Lakehouse Architecture: From Theory to Practice",
    "subtitle": "Join Akshat Mathur, Senior Software Engineer at Cloudera and Apache Hive contributor, as he delivers a comprehensive technical exploration of lakehouse architecture. This session will bridge theoretical concepts with practical implementation strategies based on Akshats extensive experience with Apache Iceberg and data platform optimization",
    "route": "/webinar/w-7-demystifying-lakehouse-architecture",
    "img": "/img/webinars/w-7-demystifying-lakehouse-architecture-cover.webp",
    "alt": "Demystifying Lakehouse Architecture: From Theory to Practice",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "29 May 2025",
    "overviewDate": "May 29, 2025",
    "videoId": "9ZG_XBwIXYY",
    "hosts": [
      "HARSHA_KALBALIA",
      "AKSHAT_MATHUR"
    ]
  },
  {
    "id": "w-6-iceberg-lakehouse-architecture-lakekeeper",
    "kind": "webinar",
    "title": "Iceberg Lakehouse Architecture: Game-Changing Capabilities and the Critical Function of REST Catalog",
    "subtitle": "Join Viktor Kessler, co-founder of Vakamo and former technical leader at MongoDB and Dremio, for an in-depth technical exploration of how Apache Iceberg is fundamentally transforming the data engineering landscape",
    "route": "/webinar/w-6-iceberg-lakehouse-architecture-lakekeeper",
    "img": "/img/webinars/w-6-iceberg-lakehouse-architecture-lakekeeper-cover.webp",
    "alt": "Iceberg Lakehouse Architecture: Game-Changing Capabilities and the Critical Function of REST Catalog",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "15 May 2025",
    "overviewDate": "May 15, 2025",
    "videoId": "Z0tEClkIT_8",
    "hosts": [
      "HARSHA_KALBALIA",
      "VIKTOR_KESSLER"
    ]
  },
  {
    "id": "w-5-women-in-data-engineering",
    "kind": "webinar",
    "title": "Women in Data: Building Technical Expertise and Career Pathways in Data Engineering",
    "subtitle": "Join us for an in-depth technical discussion with six accomplished women data engineers who are architecting the backbone of modern data-driven organizations. This 60-minute session brings together specialists from healthcare, retail, cloud platforms, and enterprise data systems to share their technical approaches to solving complex data engineering challenges",
    "route": "/webinar/w-5-women-in-data-engineering",
    "img": "/img/webinars/w-5-women-in-data-engineering-cover.webp",
    "alt": "Women in Data Engineering",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "30 April 2025",
    "overviewDate": "April 30, 2025",
    "videoId": "7fuvICHBvbc",
    "hosts": [
      "HARSHA_KALBALIA",
      "JYOTI",
      "RIYA_KHANDELWAL",
      "ADITI_FATWANI",
      "TULSI_THAKUR",
      "MITALI_GUPTA"
    ]
  },
  {
    "id": "w-4-pratical-session-on-apache-iceberg",
    "kind": "webinar",
    "title": "Practical Session on Apache Iceberg by Sachin Tripathi",
    "subtitle": "Join us on Friday, March 28th at 4 PM IST for a technical session on Apache Iceberg with Sachin Tripathi, Senior Data Engineer at EarnIn. The session will examine Icebergs ACID-like transaction model, time travel capabilities, schema evolution mechanisms, hidden partitioning system, and catalog architecture",
    "route": "/webinar/w-4-pratical-session-on-apache-iceberg",
    "img": "/img/webinars/w-4-pratical-session-on-apache-iceberg-cover.webp",
    "alt": "Practical Session on Apache Iceberg by Sachin Tripathi Webinar",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "28 March 2025",
    "overviewDate": "March 28, 2025",
    "videoId": "rkYXBdp7uSw",
    "hosts": [
      "SACHIN_TRIPATHI",
      "HARSHA_KALBALIA"
    ]
  },
  {
    "id": "w-3-cdc-unplugged",
    "kind": "webinar",
    "title": "CDC Unplugged - Modern Data Integration with Real World Insights",
    "subtitle": "Join us for a deep dive into Change Data Capture (CDC), a vital technique for enabling real-time data integration and streaming. We will trace CDCs evolution from traditional methods to its role in modern data lakehouses, while introducing key tools to help you get started. Expect actionable best practices and insightful case studies to tie everything together",
    "route": "/webinar/w-3-cdc-unplugged",
    "img": "/img/webinars/webinar-cdc-unplugged.webp",
    "alt": "CDC Unplugged Webinar",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "09 January 2025",
    "overviewDate": "January 09, 2025",
    "videoId": "iCEXVkvDVjI",
    "hosts": [
      "RAJESH_ROUT",
      "VARUN_SARAOGI",
      "HARSHA_KALBALIA"
    ]
  },
  {
    "id": "/event/leadership-forum",
    "kind": "webinar",
    "title": "A Leadership Forum for Data Engineers and MLOps",
    "subtitle": "Join us for an intensive session bringing together senior data engineers and ML practitioners. We will explore the intersection of modern data architecture and ML operations, focusing on building scalable platforms that serve both analytics and machine learning needs.",
    "route": "/event/leadership-forum",
    "img": "/img/events/e-1-leadership-forum.webp",
    "alt": "A Leadership Forum for Data Engineers and MLOps",
    "status": "archived",
    "button": "outline",
    "CTA": "Registrations Over",
    "date": "21 December 2024"
  },
  {
    "id": "w-2-best-practices-iceberg",
    "kind": "webinar",
    "title": "Best Practices for Migrating to Apache Iceberg",
    "subtitle": "Learn how to optimize your data migration process with Apache Iceberg.",
    "route": "/webinar/w-2-best-practices-iceberg",
    "img": "/img/webinars/webinar-iceberg.webp",
    "alt": "Apache Iceberg Migration",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "15 December 2024",
    "overviewDate": "December 15, 2024",
    "videoId": "8gnkqmrbGeY",
    "hosts": [
      "AMIT_GILAD",
      "YONATAN_DOLAN",
      "VISHWAS_NARAYAN",
      "HARSHA_KALBALIA"
    ]
  },
  {
    "id": "w-1-intro-iceberg",
    "kind": "webinar",
    "title": "A Journey into Data Lake: Introducing Apache Iceberg",
    "subtitle": "Learn how to set up OLAP system/platform for analysis from NoSQL Databases (MongoDB & DynamoDB) using Apache Iceberg.",
    "route": "/webinar/w-1-intro-iceberg",
    "img": "/img/webinars/webinar-intro-iceberg.webp",
    "alt": "Introduction to Apache Iceberg",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "03 October 2024",
    "overviewDate": "October 03, 2024",
    "videoId": "TO2W-5cTI6I",
    "hosts": [
      "VARUN_BAINSLA",
      "ROHAN_KHAMESHRA",
      "HARSHA_KALBALIA"
    ]
  },
  {
    "id": "10th-community-meetup",
    "kind": "meetup",
    "title": "OLake 10th Community Meetup",
    "subtitle": "OLake Community Call | Engineers, Contributors & What's Next. We're moving into double digits with these calls. We'll talk openly about where OLake is headed next, new integrations (S3, MSSQL, DB2), MOR→COW improvements, Kubernetes enhancements, and community highlights. Join us for an open discussion—questions, ideas, and feedback welcome.",
    "route": "/community/10th-community-meetup",
    "img": "/img/community/10th-olake-community-call.webp",
    "alt": "OLake 10th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "28 January 2026"
  },
  {
    "id": "9th-community-meetup",
    "kind": "meetup",
    "title": "OLake 9th Community Meetup",
    "subtitle": "Introducing Kafka-Powered CDC Pipelines and Smarter Ingestion Controls Across the Open Lakehouse. Join us to explore Kafka support, smarter sync management, simplified Iceberg destination handling, and secure connectivity options.",
    "route": "/community/9th-community-meetup",
    "img": "/img/community/9th-olake-community-call.webp",
    "alt": "OLake 9th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "12 November 2025"
  },
  {
    "id": "8th-community-meetup",
    "kind": "meetup",
    "title": "OLake 8th Community Meetup",
    "subtitle": "Join us for an end-to-end demo of OLake's latest features, showcasing the Oracle connector, filtering capabilities, incremental sync, and Helm deployment within the OLake UI.",
    "route": "/community/8th-community-meetup",
    "img": "/img/community/8th-olake-community-call.webp",
    "alt": "OLake 8th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "29 August 2025"
  },
  {
    "id": "6th-community-meetup",
    "kind": "meetup",
    "title": "OLake 6th Community Meetup",
    "subtitle": "Join us for a real-world production story from PhysicsWallah showcasing their migration from Redshift to Iceberg-based lakehouse, and explore OLake's roadmap including Golang architecture, upcoming UI, and SMT transformations.",
    "route": "/community/6th-community-meetup",
    "img": "/img/community/6th-community-meetup-cover.webp",
    "alt": "OLake 6th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "28 April 2025"
  },
  {
    "id": "5th-community-meetup",
    "kind": "meetup",
    "title": "OLake 5th Community Meetup",
    "subtitle": "Join us for a showcase of new features including Apache Iceberg as a destination for AWS S3 and local setups, MongoDB to Iceberg sync capabilities, upcoming MySQL and Postgres sync features, and performance improvements with 2-3x faster syncs.",
    "route": "/community/5th-community-meetup",
    "img": "/img/community/5th-community-meetup-cover.webp",
    "alt": "OLake 5th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "27 March 2025"
  },
  {
    "id": "4th-community-meetup",
    "kind": "meetup",
    "title": "OLake 4th Community Meetup",
    "subtitle": "Join us for updates on recent developments including faster target writer for normalization, new stats file for performance metrics, Docker Compose for MongoDB replica sets, Split Vector Strategy, and Iceberg Writer development with schema evolution.",
    "route": "/community/4th-community-meetup",
    "img": "/img/community/4th-community-meetup-cover.webp",
    "alt": "OLake 4th Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "28 February 2025"
  },
  {
    "id": "3rd-community-meetup",
    "kind": "meetup",
    "title": "OLake 3rd Community Meetup",
    "subtitle": "Join us for updates on new features including parquet writer, MongoDB 2.0 connector, Apache Iceberg Writer integration, Postgres Writer development, and a comprehensive demo of OLake's CLI functionality with MongoDB to S3 syncing.",
    "route": "/community/3rd-community-meetup",
    "img": "/img/community/3rd-community-meetup-cover.webp",
    "alt": "OLake 3rd Community Meetup",
    "status": "archived",
    "button": "secondary",
    "CTA": "Watch Now",
    "date": "13 February 2025"
  }
]

export function getWebinarsByKind(kind: WebinarKind): WebinarEntry[] {
  return WEBINARS.filter((entry) => entry.kind === kind)
}

export function getWebinarById(id: string): WebinarEntry {
  const entry = WEBINARS.find((item) => item.id === id)
  if (!entry) {
    throw new Error(`Webinar not found: ${id}`)
  }
  return entry
}

export function getWebinarHosts(entry: WebinarEntry): Host[] {
  return (entry.hosts ?? []).map((key) => HOSTS[key])
}
