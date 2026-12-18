import React, { useId, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import Tabs from '@theme/Tabs'
import useBaseUrl from '@docusaurus/useBaseUrl'
import useIsBrowser from '@docusaurus/useIsBrowser'
import {
  sanitizeTabsChildren,
  TabsProvider,
  useScrollPositionBlocker,
  useTabs,
  useTabsContextValue
} from '@docusaurus/theme-common/internal'
import type { Catalog } from '@site/src/data/integrations'
import { useIntegration } from './useIntegration'

/** From this many catalogs, one row of tabs wraps into a wall of text, so the grouped picker takes over. */
const PICKER_FROM = 6

const GROUP_LABEL: Record<Catalog['hosting'], string> = {
  'self-hosted': 'Run it yourself',
  'managed': 'Cloud services'
}

/**
 * The catalog picker. Docusaurus Tabs state with `groupId="catalog"` and `?catalog=` in the URL,
 * so the choice persists across every integration page, every picker on the page follows it, and
 * deep links work. The tab list and order come from the page front matter through the data layer;
 * the children are `<TabItem value="<catalog id>">` blocks. Every panel is in the HTML (hidden, not
 * removed), so search engines read all of them; the default tab is the engine's native catalog and
 * comes first, the rest keep the catalog rank order.
 *
 * Pages with a few catalogs get a plain row of tabs. Pages with many get the grouped picker: the
 * catalogs as chips with their logos, split into catalogs you run yourself and cloud services,
 * with the catalogs this page tested marked, and a line naming the one on show. A later picker on
 * the same page can be `compact`: one dropdown, since it follows the choice made in the first.
 */
export default function CatalogTabs({
  children,
  compact = false
}: {
  children: ReactNode
  compact?: boolean
}) {
  const { catalogs, defaultCatalog } = useIntegration()
  const ordered = [defaultCatalog, ...catalogs.filter((c) => c.id !== defaultCatalog.id)]
  const tabsProps = {
    groupId: 'catalog',
    queryString: 'catalog',
    defaultValue: defaultCatalog.id,
    values: ordered.map((c) => ({ value: c.id, label: c.label }))
  }
  if (ordered.length < PICKER_FROM) return <Tabs {...tabsProps}>{children}</Tabs>
  return (
    <CatalogPicker tabsProps={tabsProps} ordered={ordered} compact={compact}>
      {children}
    </CatalogPicker>
  )
}

interface PickerTabsProps {
  groupId: string
  queryString: string
  defaultValue: string
  values: { value: string; label: string }[]
}

function CatalogPicker({
  tabsProps,
  ordered,
  compact,
  children
}: {
  tabsProps: PickerTabsProps
  ordered: Catalog[]
  compact: boolean
  children: ReactNode
}) {
  const isBrowser = useIsBrowser()
  const value = useTabsContextValue({ ...tabsProps, children })
  return (
    // Remount after hydration, as Docusaurus Tabs does (facebook/docusaurus#5653).
    <TabsProvider value={value} key={String(isBrowser)}>
      <div className='tabs-container olake-catalog-picker'>
        {compact ? <PickerSelect ordered={ordered} /> : <PickerChips ordered={ordered} />}
        <div className='margin-top--md'>{sanitizeTabsChildren(children)}</div>
      </div>
    </TabsProvider>
  )
}

function PickerChips({ ordered }: { ordered: Catalog[] }) {
  const { frontMatter } = useIntegration()
  const tested = new Set<string>(frontMatter.tested?.catalogs ?? [])
  const { selectedValue, selectValue } = useTabs()
  const { blockElementScrollPositionUntilNextRender } = useScrollPositionBlocker()
  const groups = groupCatalogs(ordered)
  const flat = groups.flatMap((g) => g.items)
  const refs: (HTMLButtonElement | null)[] = []
  const selected = ordered.find((c) => c.id === selectedValue) ?? ordered[0]

  const pick = (el: HTMLElement, id: string) => {
    if (id === selectedValue) return
    blockElementScrollPositionUntilNextRender(el)
    selectValue(id)
  }
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1
    }
    let next: number | undefined
    if (steps[e.key]) next = (i + steps[e.key] + flat.length) % flat.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = flat.length - 1
    if (next === undefined) return
    e.preventDefault()
    refs[next]?.focus()
  }

  return (
    <div className='olake-catalog-picker__head'>
      <p className='olake-catalog-picker__title'>
        Pick your Iceberg catalog. The choice applies to every step on this page.
      </p>
      {groups.map((g) => (
        <div className='olake-catalog-picker__group' key={g.hosting}>
          <span className='olake-catalog-picker__group-label' id={`catalog-group-${g.hosting}`}>
            {GROUP_LABEL[g.hosting]}
          </span>
          <div
            role='tablist'
            aria-labelledby={`catalog-group-${g.hosting}`}
            className='olake-catalog-picker__chips'
          >
            {g.items.map((c) => {
              const i = flat.indexOf(c)
              const on = c.id === selectedValue
              return (
                <button
                  type='button'
                  role='tab'
                  key={c.id}
                  ref={(el) => {
                    refs[i] = el
                  }}
                  tabIndex={on ? 0 : -1}
                  aria-selected={on}
                  // Position in the Tabs `values`, matching `olake-tab-<n>` on the panel (theme/TabItem),
                  // so the table of contents can find the chip that opens a panel.
                  data-tab-index={ordered.indexOf(c)}
                  className={clsx('olake-catalog-chip', on && 'olake-catalog-chip--active')}
                  onClick={(e) => pick(e.currentTarget, c.id)}
                  onKeyDown={(e) => onKey(e, i)}
                >
                  {c.logo ? <ChipLogo src={c.logo} /> : null}
                  <span>{c.label}</span>
                  {tested.has(c.id) ? (
                    <span className='olake-catalog-chip__tested'>Tested</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <p className='olake-catalog-picker__showing'>
        Showing <strong>{selected.label}</strong>
        {tested.has(selected.id)
          ? ', the catalog this page was run on.'
          : '. These settings come from the destination reference, not from the run on this page.'}
      </p>
    </div>
  )
}

function groupCatalogs(ordered: Catalog[]) {
  return (
    (['self-hosted', 'managed'] as const)
      .map((h) => ({ hosting: h, items: ordered.filter((c) => c.hosting === h) }))
      .filter((g) => g.items.length > 0)
      // The group holding the default catalog comes first.
      .sort((a, b) => Number(b.items.includes(ordered[0])) - Number(a.items.includes(ordered[0])))
  )
}

function PickerSelect({ ordered }: { ordered: Catalog[] }) {
  const { frontMatter } = useIntegration()
  const tested = new Set<string>(frontMatter.tested?.catalogs ?? [])
  const { selectedValue, selectValue } = useTabs()
  const { blockElementScrollPositionUntilNextRender } = useScrollPositionBlocker()
  const groups = groupCatalogs(ordered)
  const id = useId()
  return (
    <div className='olake-catalog-picker__compact'>
      <label htmlFor={id}>Catalog</label>
      <select
        id={id}
        value={selectedValue}
        onChange={(e) => {
          blockElementScrollPositionUntilNextRender(e.currentTarget)
          selectValue(e.currentTarget.value)
        }}
      >
        {groups.map((g) => (
          <optgroup label={GROUP_LABEL[g.hosting]} key={g.hosting}>
            {g.items.map((c) => (
              <option value={c.id} key={c.id} data-tab-index={ordered.indexOf(c)}>
                {c.label}
                {tested.has(c.id) ? ' (tested)' : ''}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  )
}

function ChipLogo({ src }: { src: string }) {
  return (
    <img
      src={useBaseUrl(src)}
      alt=''
      width={16}
      height={16}
      loading='lazy'
      className='olake-catalog-chip__logo'
    />
  )
}
