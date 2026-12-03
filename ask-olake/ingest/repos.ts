// Reads a code repository: its documentation (Markdown files, Helm values files and the connector
// config specs) and its source code. Each file becomes sections, in the same shape as a page of
// the site.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Section } from './html.ts'

const isFence = (line: string) => line.trimStart().startsWith('```')
// HTML tags and comments, and Markdown images with the link around them (badges, logos). The
// words between tags are kept.
const NOT_TEXT =
  /<!--.*?-->|<\/?[a-z][^>]*>|\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\) *|!\[[^\]]*\]\([^)]*\) */gi
/** The anchor GitHub gives a heading: lower case, punctuation removed, spaces as hyphens. */
const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-')

export function markdownSections(markdown: string, pageUrl: string, pageTitle: string): Section[] {
  const sections: Section[] = []
  let path: string[] = [] // the h1, h2 and h3 above the current line
  let url = pageUrl
  let lines: string[] = []
  let inCode = false
  const close = () => {
    const text = lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (text)
      sections.push({ pageUrl, url, pageTitle, heading: path.filter(Boolean).join(' > '), text })
    lines = []
  }
  for (const line of markdown.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    if (isFence(line)) inCode = !inCode
    const heading = inCode ? null : /^(#{1,3}) +(.+?)[ #]*$/.exec(line)
    if (heading) {
      close()
      const level = heading[1].length
      const text = heading[2].replace(NOT_TEXT, '').trim()
      path = path.slice(0, level - 1)
      path[level - 1] = text
      url = `${pageUrl}#${anchorOf(text)}`
    } else {
      lines.push(inCode || isFence(line) ? line : line.replace(NOT_TEXT, '').trimEnd())
    }
  }
  close()
  return sections
}

/** A Helm values file: one section per top-level key, as YAML. */
export function yamlSections(yaml: string, pageUrl: string, pageTitle: string): Section[] {
  const groups: string[][] = [[]]
  for (const line of yaml.split('\n')) {
    if (/^\w/.test(line)) {
      // The comment lines right above a top-level key describe it, so they move with it.
      const previous = groups[groups.length - 1]
      let start = previous.length
      while (start > 0 && previous[start - 1].startsWith('#')) start--
      groups.push(previous.splice(start))
    }
    groups[groups.length - 1].push(line)
  }
  return groups
    .map((lines) => lines.join('\n').trim())
    .filter(Boolean)
    .map((text) => ({
      pageUrl,
      url: pageUrl,
      pageTitle,
      heading: /^([\w-]+):/m.exec(text)?.[1] ?? '',
      text: `\`\`\`yaml\n${text}\n\`\`\``
    }))
}

type Schema = {
  title?: string
  type?: string
  description?: string
  default?: unknown
  const?: unknown
  enum?: unknown[]
  required?: string[]
  properties?: Record<string, Schema>
  oneOf?: Schema[]
  dependencies?: Record<string, Schema>
}

/** One line per field of a JSON schema, with nested fields as `parent.child`. */
function fields(schema: Schema, parent = ''): string[] {
  const own = Object.entries(schema.properties ?? {}).flatMap(([key, field]) => {
    const name = parent ? `${parent}.${key}` : key
    const notes = [
      field.title && `"${field.title}"`,
      field.type,
      schema.required?.includes(key) && 'required',
      field.default !== undefined && `default ${JSON.stringify(field.default)}`,
      field.enum && `one of ${field.enum.map((value) => JSON.stringify(value)).join(', ')}`
    ].filter(Boolean)
    const line =
      field.const !== undefined
        ? // A fixed value marks a variant: the fields after it apply when the field has this value.
          `- When \`${name}\` is ${JSON.stringify(field.const)}:`
        : `- \`${name}\`${notes.length ? ` (${notes.join(', ')})` : ''}${field.description ? `: ${field.description}` : ''}`
    return [line, ...fields(field, name)]
  })
  // Fields that only apply for one value of another field (a catalog type, an update method).
  const variants = [...(schema.oneOf ?? []), ...Object.values(schema.dependencies ?? {})]
  return [...own, ...variants.flatMap((variant) => fields(variant, parent))]
}

/** A connector config spec (the JSON schema behind a form in OLake UI): its fields as a list. */
export function specSections(json: string, pageUrl: string, pageTitle: string): Section[] {
  const spec = JSON.parse(json)
  const text = fields(spec.jsonschema ?? spec).join('\n')
  return text ? [{ pageUrl, url: pageUrl, pageTitle, heading: '', text }] : []
}

// Source files, and the ones that say nothing about how the product behaves: tests, test data,
// mocks, copies of other projects and generated code.
const SOURCE = /\.(go|java|scala|tsx?|proto|tpl)$|\/templates\/[^/]+\.ya?ml$/
const NOT_SOURCE =
  /(^|\/)(tests?|testdata|__tests__|mocks?|vendor|generated)\/|_test\.go$|\.(test|spec)\.tsx?$|\.d\.ts$|\.pb\.go$/
const GENERATED = /generated by|do not edit|@generated/i
/** Larger than any hand-written file: data or generated code. */
const MAX_SOURCE_BYTES = 200_000
/** Declarations packed into one section. With its fences a section still fits in one chunk. */
const SECTION_CHARS = 1700
// The name a reader would search for: `func Name`, `type Name`, `class Name`, or a method.
const DECLARATION =
  /^(?:export |default |public |private |protected |static |final |abstract |async |sealed |case )*(?:(func)(?: \([^)]*\))?|(type|class|interface|enum|object|trait|function|const|var|def|message|service)) +([A-Za-z_]\w*)|^(?:public|private|protected)[\w<>[\], .?]* (\w+)\(/
// Quoted text and line comments, which can hold a brace that opens or closes nothing.
const NOT_CODE = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*$/g

/**
 * A source file: its declarations, as many per section as fit in one chunk, each section linked to
 * its first line. The licence header and the imports are left out.
 */
export function codeSections(source: string, pageUrl: string, pageTitle: string): Section[] {
  const language = /\.(\w+)$/.exec(pageUrl)?.[1] ?? ''
  // The members of a Java or Scala class are the units there. Elsewhere it is what stands at the top.
  const unitDepth = language === 'java' || language === 'scala' ? 1 : 0
  const lines = source.split('\n')
  let at = 0
  if (/^\s*\/\*/.test(source)) at = lines.findIndex((line) => line.includes('*/')) + 1
  const sections: Section[] = []
  let unit: string[] = []
  let part: { first: number; heading: string; lines: string[] } | null = null
  let depth = 0
  let importEnd = ''
  const close = () => {
    if (part)
      sections.push({
        pageUrl,
        url: `${pageUrl}#L${part.first}`,
        pageTitle,
        heading: part.heading,
        text: `\`\`\`${language}\n${part.lines.join('\n').trimEnd()}\n\`\`\``
      })
    part = null
  }
  const endUnit = (first: number) => {
    while (unit.length && !unit[unit.length - 1].trim()) unit.pop()
    if (!unit.length) return
    const size = unit.join('\n').length
    if (part && part.lines.join('\n').length + size > SECTION_CHARS) close()
    const names = unit.map((line) => DECLARATION.exec(line.trim())).find(Boolean)
    const heading = names
      ? [names[1] ?? names[2], names[3] ?? names[4]].filter(Boolean).join(' ')
      : ''
    if (part) part.lines.push('', ...unit)
    else part = { first, heading, lines: unit }
    if (!part.heading) part.heading = heading
    unit = []
  }
  let first = at + 1
  for (; at < lines.length; at++) {
    const line = lines[at]
    if (importEnd) {
      if (line.includes(importEnd)) importEnd = ''
      continue
    }
    if (depth === 0 && /^(import|package)\b/.test(line)) {
      // `import (` in Go and `import {` in TypeScript run on until the bracket closes.
      const open = /[({]\s*$/.exec(line)?.[0].trim()
      importEnd = open === '(' ? ')' : open === '{' ? '}' : ''
      continue
    }
    if (!line.trim() && depth <= unitDepth) {
      endUnit(first)
      first = at + 2
      continue
    }
    if (!unit.length) first = at + 1
    unit.push(line)
    const code = line.replace(NOT_CODE, '')
    depth += (code.match(/\{/g)?.length ?? 0) - (code.match(/\}/g)?.length ?? 0)
    if (depth < 0) depth = 0
  }
  endUnit(first)
  close()
  return sections
}

/** A licence file: its name, from the first lines of the file. The legal text is not indexed. */
export function licenceSections(text: string, pageUrl: string, pageTitle: string): Section[] {
  const name = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(', ')
  const repo = pageTitle.split(' / ')[0]
  const section = { pageUrl, url: pageUrl, pageTitle, heading: '' }
  return name ? [{ ...section, text: `${repo} is released under this licence: ${name}.` }] : []
}

/**
 * The sections of every documentation file and source file tracked in the repository at `dir`.
 * GitHub templates and notes for coding agents are left out, and so is every path in `exclude`.
 */
export function readRepo(dir: string, exclude: string[] = []): Section[] {
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
  const repo = git('remote', 'get-url', 'origin')
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/\.git$/, '')
  const name = repo.slice(repo.lastIndexOf('/') + 1)
  const skip = ['.github', 'CLAUDE.md', ...exclude].map((path) => `:!${path}`)
  // LICENSE and LICENCE without a wildcard: only the one at the top of the repository.
  const docs = ['*.md', '*values.yaml', '*spec.json', 'LICENSE', 'LICENCE']
  const code = ['*.go', '*.java', '*.scala', '*.ts', '*.tsx', '*.proto', '*.tpl', '*.yaml', '*.yml']
  const files = git('ls-files', '--', ...docs, ...code, ...skip).split('\n')
  return files.filter(Boolean).flatMap((file) => {
    // HEAD in a GitHub link is the default branch.
    const url = `${repo}/blob/HEAD/${file}`
    const text = () => readFileSync(join(dir, file), 'utf8')
    // A README inside a source folder describes the code around it (classes, call paths, internal
    // states), so it is kept with the code, not with the documentation.
    if (file.endsWith('.md'))
      return markdownSections(
        text(),
        url,
        /(^|\/)src\//.test(file) ? `${name} source code / ${file}` : `${name} / ${file}`
      )
    if (file.endsWith('values.yaml')) return yamlSections(text(), url, `${name} / ${file}`)
    if (file.endsWith('spec.json')) return specSections(text(), url, `${name} / ${file}`)
    if (/(^|\/)LICEN[SC]E$/.test(file)) return licenceSections(text(), url, `${name} / ${file}`)
    if (!SOURCE.test(file) || NOT_SOURCE.test(file)) return []
    const source = text()
    if (source.length > MAX_SOURCE_BYTES || GENERATED.test(source.slice(0, 600))) return []
    return codeSections(source, url, `${name} source code / ${file}`)
  })
}
