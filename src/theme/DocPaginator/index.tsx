import React, {type ReactNode} from 'react';
import DocPaginator from '@theme-original/DocPaginator';
import type DocPaginatorType from '@theme/DocPaginator';
import type {WrapperProps} from '@docusaurus/types';
import MDXContent from '@theme/MDXContent';
import AIAgentNote from '@site/docs/shared/AIAgentNote.mdx';

type Props = WrapperProps<typeof DocPaginatorType>;

/**
 * Closes every docs page with the note for AI agents (docs/shared/AIAgentNote.mdx), then the stock
 * previous/next navigation (the links come from the sidebar). The note sits after the page's own
 * content so that the answer, not the note, is what search snippets and AI answer engines read
 * first. It stays outside <article> because the Algolia crawler indexes only text inside it, which
 * keeps the same note on every page out of site search.
 */
export default function DocPaginatorWrapper(props: Props): ReactNode {
  return (
    <>
      <div className="markdown mt-[2rem] mb-[1.25rem]" data-print="hide">
        <MDXContent>
          <AIAgentNote />
        </MDXContent>
      </div>
      <DocPaginator {...props} />
    </>
  );
}
