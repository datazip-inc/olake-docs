import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { readReleases, releaseSections } from '../ingest/releases.ts'

afterEach(() => mock.restoreAll())

const release = (repo: string, version: string, day: string) => ({
  repo,
  tag_name: version,
  html_url: `https://github.com/datazip-inc/${repo}/releases/tag/${version}`,
  published_at: `${day}T06:06:57Z`
})

test('writes one section per product, each naming the latest release of all of them', () => {
  const sections = releaseSections([
    release('olake-go', 'v1.2.7', '2026-12-08'),
    release('olake-fusion', 'v0.2.2', '2026-11-24')
  ])
  assert.deepEqual(sections, [
    {
      pageUrl: 'https://github.com/datazip-inc/olake-go/releases/tag/v1.2.7',
      url: 'https://github.com/datazip-inc/olake-go/releases/tag/v1.2.7',
      pageTitle: 'Latest version of OLake Go, from the releases on GitHub',
      heading: '',
      text:
        'The latest version of OLake Go is v1.2.7, released on GitHub on 2026-12-08.\n\n' +
        'The latest version of each OLake product:\n\n' +
        '- OLake Go: v1.2.7 (2026-12-08)\n' +
        '- OLake Fusion: v0.2.2 (2026-11-24)'
    },
    {
      pageUrl: 'https://github.com/datazip-inc/olake-fusion/releases/tag/v0.2.2',
      url: 'https://github.com/datazip-inc/olake-fusion/releases/tag/v0.2.2',
      pageTitle: 'Latest version of OLake Fusion, from the releases on GitHub',
      heading: '',
      text:
        'The latest version of OLake Fusion is v0.2.2, released on GitHub on 2026-11-24.\n\n' +
        'The latest version of each OLake product:\n\n' +
        '- OLake Go: v1.2.7 (2026-12-08)\n' +
        '- OLake Fusion: v0.2.2 (2026-11-24)'
    }
  ])
  assert.deepEqual(releaseSections([]), [])
})

test('reads the latest release of each repository from GitHub', async () => {
  const asked: string[] = []
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    asked.push(`${url} ${(init.headers as Record<string, string>).Authorization}`)
    const repo = /repos\/datazip-inc\/([\w-]+)\//.exec(url)![1]
    return Response.json({ ...release(repo, 'v0.9.5', '2026-12-01'), body: 'notes', draft: false })
  })
  const sections = await readReleases(['olake-ui', 'olake-helm'], 'gh-token')
  assert.deepEqual(asked, [
    'https://api.github.com/repos/datazip-inc/olake-ui/releases/latest Bearer gh-token',
    'https://api.github.com/repos/datazip-inc/olake-helm/releases/latest Bearer gh-token'
  ])
  assert.deepEqual(
    sections.map((section) => section.pageTitle),
    [
      'Latest version of OLake UI, from the releases on GitHub',
      'Latest version of the OLake Helm chart, from the releases on GitHub'
    ]
  )
  assert.match(sections[1].text, /^The latest version of the OLake Helm chart is v0\.9\.5/)
})

test('fails when GitHub refuses, so that the index in use stays', async () => {
  mock.method(globalThis, 'fetch', async () => new Response('rate limited', { status: 403 }))
  await assert.rejects(readReleases(['olake-go'], 'gh-token'), /GitHub answered 403/)
})
