import DetailPage from '@site/src/components/community/lakeside/DetailPage'
import WebinarHosts from '../../components/webinars/WebinarHosts'
import WebinarCTA from '../../components/webinars/WebinarCTA'
import WebinarOverview from '../../components/webinars/WebinarOverview'

import YouTubeEmbed from '../../components/webinars/YouTubeEmbed'

import React from 'react'
import { HOSTS } from '../../data/webinarHosts'

const hosts = [HOSTS.ANKIT_SHARMA, HOSTS.NAYAN_JOSHI]

const WebinarPage = () => {
  const webinarData = {
    title: 'OLake 11th Community Meetup: Write Once, Query Anywhere? Apache Iceberg Deletes',
    summary:
      'Apache Iceberg promises "write once, query anywhere", but row-level deletes break that promise: Spark, Snowflake, Athena and Databricks each support different delete formats. In OLake Community Call #11, Ankit Sharma (Lead Engineer, OLake) explains equality deletes, position deletes and deletion vectors, and shows how OLake writes engine-compatible deletes so one Iceberg table works everywhere. The live demo runs Postgres CDC through OLake into Snowflake Horizon (Iceberg REST catalog), then queries the same table, including deletes, from Snowflake and Apache Spark.'
  }

  return (
    <DetailPage
      title={webinarData.title}
      description='Apache Iceberg equality deletes, position deletes and deletion vectors, which engines read which, and how OLake writes deletes every engine can query.'
      heading={webinarData.title}
      tag='Webinar'
      breadcrumb='webinar'
    >
      <div className='flex justify-center'>
        <YouTubeEmbed videoId='TSJDaSGix6c' title={webinarData.title} className='max-w-6xl' />
      </div>

      <WebinarOverview
        date='October 15, 2026'
        time='On-demand'
        duration='32 mins'
        summary={webinarData.summary}
        bulletPoints={[
          'Why Iceberg interoperability breaks on updates and deletes',
          'Copy-on-write vs merge-on-read',
          'Equality deletes vs position deletes vs deletion vectors (Iceberg V2 and V3)',
          'Which catalogs and query engines support which delete type',
          'How OLake builds a PebbleDB index to write position deletes fast',
          'Live demo: Postgres CDC to Snowflake Horizon, queried in Snowflake and Spark',
          'OLake Fusion for Iceberg table maintenance and compaction'
        ]}
      />

      <WebinarHosts hosts={hosts} />

      <WebinarCTA CTAText={'Ready to Join our next webinar?'} />
    </DetailPage>
  )
}

export default WebinarPage
