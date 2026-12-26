import React, { useState, useRef, useEffect } from 'react'
import Head from '@docusaurus/Head'
import { serializeJsonLd } from '@site/src/components/JsonLd'
import useDocusaurusContext from '@docusaurus/useDocusaurusContext'
import { useLocation } from '@docusaurus/router'
import SectionHeading from '@site/src/components/landing/ui/SectionHeading'
import Section from '@site/src/components/landing/ui/Section'
import Card from '@site/src/components/landing/ui/Card'
import Button from '@site/src/components/landing/ui/Button'
import { PiArrowUpRight, PiCalendarBlank, PiClock, PiMapPin } from 'react-icons/pi'
import CommunityPage from '@site/src/components/community/lakeside/CommunityPage'
import PageHero from '@site/src/components/community/lakeside/PageHero'
import { StatBand } from '@site/src/components/community/lakeside/primitives'
import WebinarGrid from '../../components/webinars/WebinarGrid'
import { getWebinarsByKind } from '../../data/webinars'

// Custom hook for dynamic iframe height
const useDynamicIframeHeight = (src) => {
  const [height, setHeight] = useState(200)
  const iframeRef = useRef(null)

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return

    // Method 2: Listen for postMessage from iframe
    const handleMessage = (event) => {
      if (event.origin === 'https://app.livestorm.co' && event.data?.type === 'resize') {
        setHeight(Math.max(200, event.data.height))
      }
    }

    const updateHeight = () => {
      // Try multiple approaches to get the right height
      try {
        // Method 1: Try to access iframe content (may fail due to CORS)
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document
        if (iframeDoc) {
          const bodyHeight = iframeDoc.body?.scrollHeight || iframeDoc.documentElement?.scrollHeight
          if (bodyHeight && bodyHeight > 0) {
            setHeight(Math.max(200, bodyHeight + 20))
            return
          }
        }
      } catch (e) {
        // CORS restrictions - use fallback methods
      }

      // Method 3: Set a reasonable default based on content type
      // For Livestorm embeds, we'll use a responsive height optimized for 2 events
      const updateResponsiveHeight = () => {
        const viewportWidth = window.innerWidth
        let responsiveHeight = 300

        if (viewportWidth < 640) {
          responsiveHeight = 400 // Mobile: more space for 2 events
        } else if (viewportWidth < 1024) {
          responsiveHeight = 450 // Tablet: medium height for 2 events
        } else {
          responsiveHeight = 500 // Desktop: larger height for 2 events
        }

        setHeight(responsiveHeight)
      }

      updateResponsiveHeight()
    }

    // Add event listeners
    window.addEventListener('message', handleMessage)
    window.addEventListener('resize', updateHeight)

    // Update height on load with a single timeout
    const timeout = setTimeout(updateHeight, 1000)

    // Cleanup function
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('message', handleMessage)
      window.removeEventListener('resize', updateHeight)
    }
  }, [src])

  return { height, iframeRef }
}

interface ActiveEvent {
  title: string
  description: string
  date: string
  time: string
  location: string
  img: string
  alt: string
  registerUrl: string
  registerLabel: string
  /** ISO timestamp; the event drops off the list after it, client-side only. */
  endsAt: string
}

// Events we register people for outside Livestorm. Each one shows under "Active Events" until
// `endsAt` passes; when none is left, the Livestorm upcoming-events embed shows instead.
// The static HTML renders every entry here (the date filter runs after mount), so remove an
// entry once its event is over.
const activeEvents: ActiveEvent[] = []

const WebinarsPage = () => {
  const { siteConfig } = useDocusaurusContext()
  const location = useLocation()
  const siteUrl = siteConfig?.url || 'https://olake.io'
  const canonicalUrl = `${siteUrl}${location.pathname}`
  // Filtered after mount so the static build and the first render agree.
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => setNow(Date.now()), [])
  const upcomingEvents = activeEvents.filter(
    (event) => now === null || Date.parse(event.endsAt) > now
  )

  // Use the dynamic iframe height hook
  const { height: iframeHeight, iframeRef } = useDynamicIframeHeight(
    'https://app.livestorm.co/datazip-inc/upcoming?limit=2'
  )

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    'name': 'OLake',
    'alternateName': 'Datazip, Inc. (OLake project)',
    'url': 'https://olake.io/',
    'logo': 'https://olake.io/img/logo/olake-blue.svg',
    'sameAs': [
      'https://github.com/datazip-inc/olake-go',
      'https://x.com/_olake',
      'https://www.linkedin.com/company/datazipio/',
      'https://www.youtube.com/@olakeio'
    ],
    'address': {
      '@type': 'PostalAddress',
      'streetAddress': '16192 COASTAL HWY',
      'addressLocality': 'LEWES',
      'addressRegion': 'DE',
      'postalCode': '19958',
      'addressCountry': 'US'
    }
  }

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    'url': 'https://olake.io/',
    'name': 'OLake: Open Source Data Replication to Apache Iceberg',
    'description':
      'Open-source tool for replicating databases, Kafka and S3 to Apache Iceberg and Parquet, with change data capture (CDC) from Postgres, MySQL/MariaDB, MongoDB and SQL Server, streaming from Kafka, and full or incremental sync from Oracle, Db2 and S3. Benchmarked at 580,113 rows per second on a 4-billion-row Postgres full load.',
    'publisher': {
      '@type': 'Organization',
      'name': 'OLake'
    },
    'potentialAction': {
      '@type': 'SearchAction',
      'target': 'https://olake.io/search?q={search_term_string}',
      'query-input': 'required name=search_term_string'
    }
  }

  const webinarPageSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    'url': canonicalUrl,
    'name': 'Events & Webinars',
    'description':
      'Join our upcoming events and webinars to learn about the latest in ETL, Apache Iceberg, and modern data engineering practices.',
    'isPartOf': {
      '@type': 'WebSite',
      'url': 'https://olake.io/',
      'name': 'OLake'
    },
    'publisher': {
      '@type': 'Organization',
      'name': 'OLake',
      'url': 'https://olake.io/',
      'logo': {
        '@type': 'ImageObject',
        'url': 'https://olake.io/img/logo/olake-blue.svg',
        'width': 32,
        'height': 32
      }
    }
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': [
      {
        '@type': 'ListItem',
        'position': 1,
        'name': 'Home',
        'item': 'https://olake.io/'
      },
      {
        '@type': 'ListItem',
        'position': 2,
        'name': 'Community',
        'item': 'https://olake.io/community/'
      },
      {
        '@type': 'ListItem',
        'position': 3,
        'name': 'Webinars',
        'item': canonicalUrl
      }
    ]
  }

  const jsonLdSchemas = [
    { id: 'organization', data: organizationSchema },
    { id: 'website', data: websiteSchema },
    { id: 'webPage', data: webinarPageSchema },
    { id: 'breadcrumb', data: breadcrumbSchema }
  ]

  // Define webinars data directly
  const webinars = getWebinarsByKind('webinar')

  const SEO_DESCRIPTION =
    'Join our upcoming events and webinars to learn about the latest in ETL, Apache Iceberg, and modern data engineering practices'

  return (
    <CommunityPage
      title='OLake Events & Webinars'
      description={SEO_DESCRIPTION}
      activePath='/webinar'
      hero={
        <PageHero
          badge='Learn from Industry Experts'
          title='Events & Webinars'
          description='Join our community of data engineers and learn about the latest in Apache Iceberg, Change Data Capture, and modern data architecture practices'
        />
      }
    >
      <Head>
        <meta property='og:type' content='website' />
        <meta property='og:title' content='OLake Events & Webinars' />
        <meta property='og:description' content={SEO_DESCRIPTION} />
        <meta property='og:url' content={canonicalUrl} />
        <meta property='og:site_name' content='OLake' />
        <meta property='og:locale' content='en_US' />
        <meta property='og:image' content='https://olake.io/img/logo/olake-og-card.png' />
        <meta name='twitter:image' content='https://olake.io/img/logo/olake-og-card.png' />
        {jsonLdSchemas.map((schema) => (
          <script key={schema.id} type='application/ld+json'>
            {serializeJsonLd(schema.data)}
          </script>
        ))}
      </Head>

      {/* Stats */}
      <Section flush className='pt-[8px]'>
        <StatBand
          items={[
            { value: '25+', label: 'Technical Sessions' },
            { value: '500+', label: 'Community Members' },
            { value: '2+', label: 'Years Running' }
          ]}
        />
      </Section>

      {/* Upcoming Events Embed with Dynamic Sizing */}
      <Section className='pt-[56px] pb-0 lg:pt-[96px] lg:pb-0'>
        <p className='text-center text-[15px] font-medium tracking-wide text-olake-muted lg:text-[16px]'>
          Active Events
        </p>
        {upcomingEvents.length > 0 ? (
          // Same frame as the Livestorm embed: an "Upcoming events" heading row, then one row per event.
          <Card className='mt-[16px] w-full lg:mt-[20px]'>
            <h3 className='m-0 border-0 border-b border-solid border-olake-line px-[20px] py-[16px] text-[17px] font-semibold text-olake-ink lg:px-[24px] lg:py-[20px] lg:text-[18px]'>
              Upcoming events
            </h3>
            <ul className='m-0 list-none p-0'>
              {upcomingEvents.map((event) => (
                <li
                  key={event.registerUrl}
                  className='flex flex-col gap-[16px] border-0 border-solid border-olake-line p-[12px] not-last:border-b md:flex-row md:items-center md:gap-[28px] lg:p-[16px]'
                >
                  <a
                    href={event.registerUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    tabIndex={-1}
                    aria-hidden='true'
                    className='block shrink-0 md:w-[46%]'
                  >
                    <img
                      src={event.img}
                      alt={event.alt}
                      width={1200}
                      height={600}
                      decoding='async'
                      className='block aspect-[2/1] h-auto w-full rounded-[10px] border border-solid border-olake-line object-cover'
                    />
                  </a>
                  <div className='flex flex-col px-[4px] pb-[4px] md:py-[8px] md:pr-[12px]'>
                    <p className='text-[13px] font-medium tracking-wide text-olake-blue'>
                      Hacktoberfest 2026 · In person
                    </p>
                    <h4 className='mt-[10px] text-[20px] leading-[1.3] font-normal text-olake-ink lg:text-[24px]'>
                      {event.title}
                    </h4>
                    <ul className='mt-[14px] flex flex-col gap-[6px] text-[14px] text-olake-text-2'>
                      <li className='flex items-center gap-[8px]'>
                        <PiCalendarBlank aria-hidden='true' className='shrink-0 text-olake-muted' />
                        <span>{event.date}</span>
                      </li>
                      <li className='flex items-center gap-[8px]'>
                        <PiClock aria-hidden='true' className='shrink-0 text-olake-muted' />
                        <span>{event.time}</span>
                      </li>
                      <li className='flex items-center gap-[8px]'>
                        <PiMapPin aria-hidden='true' className='shrink-0 text-olake-muted' />
                        <span>{event.location}</span>
                      </li>
                    </ul>
                    <p className='mt-[14px] text-[14px] leading-[1.6] text-olake-text-2 lg:text-[15px]'>
                      {event.description}
                    </p>
                    <div className='mt-[20px]'>
                      <Button href={event.registerUrl} external>
                        {event.registerLabel}
                        <PiArrowUpRight aria-hidden='true' />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          // The Livestorm embed draws its own 1px square frame at the iframe edge; the 1px negative margin
          // pushes it out of the Card's overflow clip so only the shared 16px outline shows.
          <Card className='mt-[16px] w-full lg:mt-[20px]'>
            <iframe
              ref={iframeRef}
              width='100%'
              height={iframeHeight}
              frameBorder='0'
              src='https://app.livestorm.co/datazip-inc/upcoming?limit=2'
              title='OLake by Datazip events | Livestorm'
              className='-m-px block w-[calc(100%+2px)] max-w-none'
              style={{
                height: 'auto',
                transition: 'height 0.3s ease-in-out',
                border: 'none',
                overflow: 'hidden'
              }}
            />
          </Card>
        )}
      </Section>

      {/* Featured Events & Webinars Section */}
      <Section>
        <SectionHeading
          eyebrow='Technical Sessions'
          title='Featured Events & Webinars'
          body='Deep dive into Apache Iceberg, CDC strategies, and modern data engineering practices with industry experts and practitioners'
          align='center'
        />
        <div className='mt-[28px] lg:mt-[44px]'>
          <WebinarGrid webinars={webinars} />
        </div>
      </Section>
    </CommunityPage>
  )
}

export default WebinarsPage
