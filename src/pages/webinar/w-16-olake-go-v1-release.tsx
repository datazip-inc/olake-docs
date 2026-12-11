import DetailPage from '@site/src/components/community/lakeside/DetailPage'
import WebinarHosts from '../../components/webinars/WebinarHosts'
import WebinarCTA from '../../components/webinars/WebinarCTA'
import WebinarOverview from '../../components/webinars/WebinarOverview'

import YouTubeEmbed from '../../components/webinars/YouTubeEmbed'

import React from 'react'
import { HOSTS } from '../../data/webinarHosts'

const hosts = [HOSTS.SHRESHTHA_GUPTA, HOSTS.NAYAN_JOSHI, HOSTS.VISHAL_M, HOSTS.SAKSHAM_SAMARTH]

const WebinarPage = () => {
  const webinarData = {
    title: 'OLake Go v1.0 Release Webinar: Streams V2, GitOps, Kafka Upsert & Snapshot Expiry',
    summary:
      'OLake Go v1.0 is here. The OLake engineering team walks through Streams V2, GitOps and Kafka upsert for Apache Iceberg, with live demos of GitOps and Kafka upsert, plus snapshot expiry in OLake Fusion. OLake is an open-source platform for data replication into Apache Iceberg (OLake Go) and Iceberg table maintenance (OLake Fusion).'
  }

  return (
    <DetailPage
      title={webinarData.title}
      description='The OLake Go v1.0 release webinar: Streams V2, GitOps, Kafka upsert into Apache Iceberg with live demos, and snapshot expiry in OLake Fusion.'
      heading={webinarData.title}
      tag='Webinar'
      breadcrumb='webinar'
    >
      <div className='flex justify-center'>
        <YouTubeEmbed videoId='-v1bs9bKuj0' title={webinarData.title} className='max-w-6xl' />
      </div>

      <WebinarOverview
        date='November 26, 2026'
        time='On-demand'
        duration='36 mins'
        summary={webinarData.summary}
        bulletPoints={[
          'What OLake is: OLake Go for replication into Apache Iceberg and OLake Fusion for Iceberg table maintenance',
          'What changes in OLake Go v1.0',
          'Streams V2: the new stream configuration',
          'GitOps for OLake jobs, with a live demo',
          'Kafka upsert into Apache Iceberg, with a live demo',
          'Recent OLake releases',
          'Snapshot expiry in OLake Fusion',
          'Q&A with the OLake engineering team'
        ]}
      />

      <WebinarHosts hosts={hosts} />

      <WebinarCTA CTAText={'Ready to Join our next webinar?'} />
    </DetailPage>
  )
}

export default WebinarPage
