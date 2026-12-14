import type { Section } from './html.ts'
import { get } from './issues.ts'

type Release = { repo: string; tag_name: string; html_url: string; published_at: string }

const PRODUCTS: Record<string, string> = {
  'olake-go': 'OLake Go',
  'olake-ui': 'OLake UI',
  'olake-helm': 'the OLake Helm chart',
  'olake-fusion': 'OLake Fusion'
}
const product = ({ repo }: Release) => PRODUCTS[repo] ?? repo
const day = ({ published_at }: Release) => published_at.slice(0, 10)

export function releaseSections(releases: Release[]): Section[] {
  const all = releases
    .map(
      (release) =>
        `- ${product(release).replace(/^the /, '')}: ${release.tag_name} (${day(release)})`
    )
    .join('\n')
  return releases.map((release) => ({
    pageUrl: release.html_url,
    url: release.html_url,
    pageTitle: `Latest version of ${product(release)}, from the releases on GitHub`,
    heading: '',
    text: `The latest version of ${product(release)} is ${release.tag_name}, released on GitHub on ${day(release)}.\n\nThe latest version of each OLake product:\n\n${all}`
  }))
}

export async function readReleases(repos: string[], token?: string): Promise<Section[]> {
  const releases = await Promise.all(
    repos.map(async (repo) => ({
      ...(await get<Release>(`/repos/datazip-inc/${repo}/releases/latest`, token)),
      repo
    }))
  )
  return releaseSections(releases)
}
