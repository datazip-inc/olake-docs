import React from 'react'
import Head from '@docusaurus/Head'
import SectionHeader from '../SectionHeader'
import './faq.css'

/**
 * FAQ list for blog posts: `<Faq data={[{ question, answer }]} showHeading={false} />`.
 *
 * Native <details>/<summary>, so it opens with the keyboard (Enter/Space) and every answer stays in
 * the DOM while collapsed (search engines and assistants read it). The box, summary row, hover,
 * focus ring and open divider come from the shared `details.alert` rules in
 * src/css/content-elements.css; faq.css only adds the caret and the gap between items.
 * Many posts write `answer` as JSX, so FAQPage JSON-LD is emitted only when every question and answer
 * is a plain string; the "Q1. " numbering is left out of the structured data.
 */
const FaqItem = ({ question, answer }) => (
  <details className='alert olake-faq__item'>
    <summary>
      <span className='olake-faq__question'>{question}</span>
    </summary>
    <div className='olake-faq__answer'>{answer}</div>
  </details>
)

const faqJsonLd = (data) => {
  if (!data.every((item) => typeof item.question === 'string' && typeof item.answer === 'string')) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: data.map((item) => ({
      '@type': 'Question',
      name: item.question.replace(/^Q\d+\.\s*/, ''),
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }
}

const Faq = ({ data, showHeading }) => {
  if (!data?.length) return null
  const jsonLd = faqJsonLd(data)
  return (
    <div className='olake-faq'>
      {jsonLd && (
        <Head>
          <script type='application/ld+json'>{JSON.stringify(jsonLd)}</script>
        </Head>
      )}
      {showHeading && <SectionHeader heading={<>Frequently Asked Questions</>} />}
      {data.map((item, index) => (
        <FaqItem key={index} question={item.question} answer={item.answer} />
      ))}
    </div>
  )
}

export default Faq
