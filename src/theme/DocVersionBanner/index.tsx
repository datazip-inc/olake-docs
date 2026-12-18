import React, {type ReactNode} from 'react';
import DocVersionBanner from '@theme-original/DocVersionBanner';
import type DocVersionBannerType from '@theme/DocVersionBanner';
import type {WrapperProps} from '@docusaurus/types';

type Props = WrapperProps<typeof DocVersionBannerType>;

/**
 * The stock version banner only. The note for AI agents (docs/shared/AIAgentNote.mdx) used to open
 * every docs page here; it now closes the page (src/theme/DocPaginator), so the page's own answer is
 * the first thing a reader, a search snippet or an AI answer engine sees.
 */
export default function DocVersionBannerWrapper(props: Props): ReactNode {
  return <DocVersionBanner {...props} />;
}
