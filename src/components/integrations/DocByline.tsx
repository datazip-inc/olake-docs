import React from 'react'
import Link from '@docusaurus/Link'
import { useDoc } from '@docusaurus/plugin-content-docs/client'
import { PEOPLE } from '@site/src/data/integrations'

/**
 * Byline for integration pages that are not a tested "X to Y" pair (no `integration:` block), such
 * as the database to Iceberg on Amazon S3 hub. The author comes from the page's `author:` front
 * matter, an id in src/data/integrations/people.ts. The TechArticle JSON-LD names the same author,
 * so the structured data only claims what the page shows.
 */
export default function DocByline() {
  const { frontMatter } = useDoc()
  const id = (frontMatter as { author?: string }).author
  const author = id ? PEOPLE[id] : undefined
  if (!author) return null
  return (
    <p className='olake-integration-byline mb-[20px] mt-[-4px] text-[14px] leading-[1.5] text-olake-muted'>
      By{' '}
      {author.page ? (
        <Link to={author.page} className='font-medium text-olake-ink no-underline hover:underline'>
          {author.name}
        </Link>
      ) : (
        <span className='font-medium text-olake-ink'>{author.name}</span>
      )}
      , {author.title}
    </p>
  )
}
