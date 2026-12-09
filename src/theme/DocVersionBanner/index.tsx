import React, {type ReactNode} from 'react';
import DocVersionBanner from '@theme-original/DocVersionBanner';
import type DocVersionBannerType from '@theme/DocVersionBanner';
import type {WrapperProps} from '@docusaurus/types';
import MDXContent from '@theme/MDXContent';
import AIAgentNote from '@site/docs/shared/AIAgentNote.mdx';

type Props = WrapperProps<typeof DocVersionBannerType>;

/**
 * Opens every docs page with the note for AI agents (docs/shared/AIAgentNote.mdx). Agents read olake.io as
 * Markdown, which Cloudflare makes without the navbar, sidebar and title, so this is the first block they
 * read. It sits outside <article> because the Algolia crawler indexes only text inside it, which keeps the
 * same note on every page out of site search.
 */
export default function DocVersionBannerWrapper(props: Props): ReactNode {
  return (
    <>
      <DocVersionBanner {...props} />
      <div className="markdown mb-[1.25rem]" data-print="hide">
        <MDXContent>
          <AIAgentNote />
        </MDXContent>
      </div>
    </>
  );
}
