/**
 * Navigation model for the Lakeside navbar (pill on the landing pages, bar everywhere else) and for
 * the docs mobile drawer. The hrefs are the site's existing routes.
 */
export const GITHUB_REPO_URL = 'https://github.com/datazip-inc/olake-go'
export const FUSION_GITHUB_REPO_URL = 'https://github.com/datazip-inc/olake-fusion'
export const SLACK_URL = '/slack/'
export const GO_QUICKSTART = '/docs/getting-started/quickstart/'
const FUSION_QUICKSTART = '/docs/fusion/getting-started/quickstart/'
export const PRICING_LINK = { label: 'Pricing', href: '/contact/' }

export interface LakesideNavLink {
  label: string
  href: string
  /** External links open in a new tab and get rel="noopener noreferrer". */
  external?: boolean
}

export interface MegaColumn {
  title: string
  subtitle: string
  icon: 'go' | 'fusion' | 'learn' | 'customers' | 'community'
  /** Makes the column header (icon, title, subtitle) a link, e.g. a product's overview page. */
  href?: string
  links: LakesideNavLink[]
}

/** Wide desktop panel: a featured card, link columns and a help band. Mobile uses `items`. */
export interface MegaMenu {
  /** Optional blue card on the left; menus without one use the full width for their columns. */
  feature?: { eyebrow?: string; title: string; text?: string; cta: LakesideNavLink }
  columns: MegaColumn[]
  band: { title: string; text: string; cta: LakesideNavLink; icon: 'slack' | 'github' | 'arrow' }
}

export interface LakesideNavEntry {
  label: string
  href?: string
  items?: LakesideNavLink[]
  mega?: MegaMenu
  /** Shown in the mobile drawer only; the desktop navbar leaves it out. */
  mobileOnly?: boolean
}

/** Products mega menu. */
const PRODUCTS_MEGA: MegaMenu = {
  feature: {
    title: 'Replicate, then maintain',
    cta: { label: 'Try OLake Go', href: GO_QUICKSTART }
  },
  columns: [
    {
      title: 'OLake Go',
      subtitle: 'Databases, Kafka & S3 → Iceberg',
      icon: 'go',
      href: '/olake-go',
      links: [
        { label: 'Documentation', href: '/docs' },
        { label: 'Quickstart', href: GO_QUICKSTART },
        { label: 'GitHub', href: GITHUB_REPO_URL, external: true }
      ]
    },
    {
      title: 'OLake Fusion',
      subtitle: 'Iceberg table maintenance',
      icon: 'fusion',
      href: '/olake-fusion',
      links: [
        { label: 'Documentation', href: '/docs/fusion/getting-started/overview' },
        { label: 'Quickstart', href: FUSION_QUICKSTART },
        { label: 'GitHub', href: FUSION_GITHUB_REPO_URL, external: true }
      ]
    }
  ],
  band: {
    title: 'Not sure where to start?',
    text: 'Tell the OLake team about your setup.',
    cta: { label: 'Contact us', href: '/contact/' },
    icon: 'arrow'
  }
}

/** Resources mega menu. Customer names are the story routes that exist on the site. */
const RESOURCES_MEGA: MegaMenu = {
  feature: {
    title: 'Read the OLake blog',
    text: 'Guides and comparisons on moving data into Apache Iceberg.',
    cta: { label: 'Browse the blog', href: '/blog' }
  },
  columns: [
    {
      title: 'Learn',
      subtitle: 'Guides and talks',
      icon: 'learn',
      links: [
        { label: 'Blog', href: '/blog' },
        { label: 'Runbooks', href: '/docs/runbooks' },
        { label: 'Comparisons', href: '/compare' },
        { label: 'Webinars & events', href: '/webinar' },
        { label: 'Documentation', href: '/docs' }
      ]
    },
    {
      title: 'Customers',
      subtitle: 'How teams use OLake',
      icon: 'customers',
      links: [
        { label: 'All customer stories', href: '/customer-stories' },
        { label: 'Xeno', href: '/customer-stories/xeno-aws-dms-alternative-mysql-cdc/' },
        { label: 'Bitespeed', href: '/customer-stories/bitespeed-segmentation-queries/' },
        { label: 'PhysicsWallah', href: '/customer-stories/physicswallah-mongodb-cdc-iceberg/' },
        { label: 'Cordial', href: '/customer-stories/cordial-real-time-data-sync/' }
      ]
    },
    {
      title: 'Community',
      subtitle: 'Open source, together',
      icon: 'community',
      links: [
        { label: 'OLake community', href: '/community' },
        { label: 'Contributing guide', href: '/docs/community/contributing/' },
        { label: 'Slack', href: SLACK_URL },
        { label: 'About us', href: '/about-us' }
      ]
    }
  ],
  band: {
    title: 'OLake is open source',
    text: 'Star the repo, report an issue or send a pull request.',
    cta: { label: 'Star on GitHub', href: GITHUB_REPO_URL, external: true },
    icon: 'github'
  }
}

export const LAKESIDE_NAV: LakesideNavEntry[] = [
  { label: 'Home', href: '/' },
  {
    label: 'Products',
    mega: PRODUCTS_MEGA,
    items: [
      { label: 'OLake Go', href: '/olake-go' },
      { label: 'OLake Fusion', href: '/olake-fusion' }
    ]
  },
  {
    label: 'Resources',
    mega: RESOURCES_MEGA,
    items: [
      { label: 'Blog', href: '/blog' },
      { label: 'Runbooks', href: '/docs/runbooks' },
      { label: 'Comparisons', href: '/compare' },
      { label: 'Customer Stories', href: '/customer-stories' },
      { label: 'Webinars & Events', href: '/webinar' },
      { label: 'OLake Community', href: '/community' },
      { label: 'Iceberg Blogs', href: '/blog/tags/iceberg/' }
    ]
  },
  {
    label: 'Docs',
    mobileOnly: true,
    items: [
      { label: 'OLake Go', href: '/docs' },
      { label: 'OLake Fusion', href: '/docs/fusion/getting-started/overview' }
    ]
  },
  { label: PRICING_LINK.label, href: PRICING_LINK.href }
]

const LAKESIDE_CTA: LakesideNavLink = { label: "Try, It's Free", href: GO_QUICKSTART }
const FUSION_CTA: LakesideNavLink = { ...LAKESIDE_CTA, href: FUSION_QUICKSTART }

/** The navbar's call to action: OLake Fusion's quickstart on Fusion pages, OLake Go's elsewhere. */
export const lakesideCta = (pathname: string): LakesideNavLink =>
  /^\/(olake-fusion|docs\/fusion)(\/|$)/.test(pathname) ? FUSION_CTA : LAKESIDE_CTA

export const LAKESIDE_GITHUB: LakesideNavLink = {
  label: 'GitHub',
  href: GITHUB_REPO_URL,
  external: true
}

export const LAKESIDE_SLACK: LakesideNavLink = {
  label: 'Slack community',
  href: SLACK_URL
}
