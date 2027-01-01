import DetailPage from '@site/src/components/community/lakeside/DetailPage'
import WebinarHosts from '../../components/webinars/WebinarHosts'
import WebinarCTA from '../../components/webinars/WebinarCTA'
import WebinarOverview from '../../components/webinars/WebinarOverview'

import YouTubeEmbed from '../../components/webinars/YouTubeEmbed'

import React from 'react'
import { getWebinarById, getWebinarHosts } from '../../data/webinars'

const webinar = getWebinarById('w-14-iceberg-for-agents')
const hosts = getWebinarHosts(webinar)

const WebinarPage = () => {
  const webinarData = {
    title: webinar.title,
    summary:
      "AI agents fail in production because they're overwhelmed with data but starved for context. LLM models aren't the problem. The bottleneck is the data stack: fragmented silos, inconsistent definitions, and logic hidden in tribal knowledge. Agents need structured, reliable, and interpretable context—not just data access. In this session, we'll show how Apache Iceberg becomes the backbone of AI-ready pipelines. You'll learn how to elevate your Iceberg implementation from a storage format to a live context layer that powers structured retrieval-augmented generation (RAG), schema-aware agents, and autonomous reasoning grounded in truth."
  }

  return (
    <DetailPage
      title={webinarData.title}
      description='How Apache Iceberg can serve as the context layer for AI agents, powering structured RAG, schema-aware agents and AI-ready data pipelines.'
      heading={webinarData.title}
      tag='Webinar'
      breadcrumb='webinar'
    >
      <div className='flex justify-center'>
        <YouTubeEmbed videoId={webinar.videoId} className='max-w-6xl' />
      </div>

      <WebinarOverview
        date={webinar.overviewDate ?? webinar.date}
        time='8:30 PM IST'
        duration='60 mins'
        summary={webinarData.summary}
        bulletPoints={[
          'Iceberg Foundations for AI - from ACID to Time Travel',
          'From Rows to Relationships - The role of the semantic layer',
          'Structured RAG in Practice - Fully open source',
          'Solving State Skew: How snapshot isolation prevents agents from reasoning across inconsistent data states',
          'The 4 levels of AI-ready data: Raw → Structured → Context → Action',
          'Hybrid retrieval architecture: Combining structured RAG (deterministic) with vector RAG (contextual)',
          'Live demo: Open-source stack with semantic query translation',
          'Architecture diagrams, real code, and production patterns'
        ]}
      />

      <WebinarHosts hosts={hosts} />

      <WebinarCTA CTAText={'Ready to Join our next webinar?'} />
    </DetailPage>
  )
}

export default WebinarPage
