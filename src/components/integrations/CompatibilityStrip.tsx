import React from 'react'
import Link from '@docusaurus/Link'
import {
  CATALOGS,
  DELETE_FORMAT_LABELS,
  ENGINES,
  type DeleteFormat,
  type EngineId,
  type Support
} from '@site/src/data/integrations'
import { useIntegration } from './useIntegration'

const MARK: Record<Support, string> = { yes: 'Yes', partial: 'Partial', no: 'No' }

const ALL_FORMATS: DeleteFormat[] = ['eq', 'pos', 'dv']

const SHORT_FORMAT: Record<DeleteFormat, string> = {
  eq: 'Equality deletes',
  pos: 'Positional deletes',
  dv: 'Deletion vectors (v3)'
}

/** Joins labels as "a", "a or b", "a, b or c". */
function orList(items: string[]): string {
  return items.length < 3
    ? items.join(' or ')
    : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}

/**
 * The catalogs this page offers, one row each, from catalogs.ts and engines.ts: what the catalog
 * suits, how the page's engine reads it, the delete formats that work for this catalog and engine
 * together, and how OLake Go signs in. The delete formats are the catalog's own limit (Unity,
 * Horizon, Nessie) narrowed by what the engine reads; on a page for one engine, the upsert type to
 * pick in OLake Go is marked. Which catalog the page was run on is in the byline and the How we
 * tested block, not in this table.
 */
export function CatalogStrip() {
  const { engine, catalogs } = useIntegration()
  const generic = engine.id === 'iceberg'
  return (
    <div className='olake-compat-strip-wrap'>
      <table className='olake-compat-strip'>
        <thead>
          <tr>
            <th>Catalog</th>
            <th>{generic ? 'How readers connect' : `How ${engine.label} reads it`}</th>
            <th>Delete formats that work</th>
            <th>OLake Go signs in with</th>
          </tr>
        </thead>
        <tbody>
          {catalogs.map((c) => {
            const support = engine.catalogs[c.id]
            const catalogTakes = c.deleteFormats ?? ALL_FORMATS
            const formats =
              support && support.reads !== 'no'
                ? ALL_FORMATS.filter((f) => catalogTakes.includes(f) && engine.deletes[f] !== 'no')
                : []
            const notTaken = ALL_FORMATS.filter((f) => !catalogTakes.includes(f))
            const pick =
              !generic && formats.includes(engine.recommendedDelete)
                ? engine.recommendedDelete
                : undefined
            return (
              <tr key={c.id}>
                <td>
                  <Link to={c.docsPath}>{c.label}</Link>
                  <span className='olake-compat-strip__sub'>{c.fitsWhen}</span>
                </td>
                <td>
                  {support ? (
                    <>
                      {support.reads === 'yes' ? null : <strong>{MARK[support.reads]}: </strong>}
                      {support.how}
                      {support.note ? (
                        <span className='olake-compat-strip__sub'>{support.note}</span>
                      ) : null}
                    </>
                  ) : (
                    `${engine.label} does not read this catalog`
                  )}
                </td>
                <td>
                  {formats.length ? (
                    <ul className='olake-compat-strip__formats'>
                      {formats.map((f) => (
                        <li key={f}>
                          {SHORT_FORMAT[f]}
                          {engine.deletes[f] === 'partial' ? ' (partial)' : ''}
                          {f === pick ? (
                            <span className='olake-compat-strip__pick'>Recommended</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    'None'
                  )}
                  {notTaken.length && formats.length ? (
                    <span className='olake-compat-strip__sub'>
                      {c.label} takes no{' '}
                      {orList(
                        notTaken.map((f) => SHORT_FORMAT[f].replace(' (v3)', '').toLowerCase())
                      )}
                      .
                    </span>
                  ) : null}
                </td>
                <td>{c.authTypes.join(', ')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Which row-level delete formats each engine on the page can read. The main engine comes
 * first, then the engines in `alsoRead`. The recommended OLake Go upsert type is the one every
 * listed engine reads.
 */
export function DeleteFormatTable({ engines }: { engines?: EngineId[] }) {
  const { engine } = useIntegration()
  const ids: EngineId[] = [engine.id, ...(engines ?? []).filter((e) => e !== engine.id)]
  const formats: DeleteFormat[] = ['eq', 'pos', 'dv']
  return (
    <>
      <table className='olake-delete-formats'>
        <thead>
          <tr>
            <th>Engine</th>
            {formats.map((f) => (
              <th key={f}>{DELETE_FORMAT_LABELS[f]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const e = ENGINES[id]
            return (
              <tr key={id}>
                <td>
                  <a href={e.docsUrl} target='_blank' rel='noopener noreferrer'>
                    {e.label}
                  </a>{' '}
                  <span className='text-olake-muted'>({e.version})</span>
                </td>
                {formats.map((f) => (
                  <td key={f}>{MARK[e.deletes[f]]}</td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>{engine.deletesNote}</p>
    </>
  )
}

/** Label of a catalog, for prose inside MDX: `<CatalogName id="horizon" />`. */
export function CatalogName({ id }: { id: keyof typeof CATALOGS }) {
  return <>{CATALOGS[id]?.label ?? id}</>
}
