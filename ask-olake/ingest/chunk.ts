import type { Section } from './html.ts'

export type Chunk = {
  url: string
  pageUrl: string
  title: string
  text: string
}

export const MAX_CHARS = 2000
export const MIN_CHARS = 200

function pack(units: string[], separator: string, limit: number): string[] {
  const pieces: string[] = []
  for (const unit of units) {
    const last = pieces.length - 1
    if (last >= 0 && pieces[last].length + separator.length + unit.length <= limit) {
      pieces[last] += separator + unit
    } else {
      pieces.push(unit)
    }
  }
  return pieces
}

const isFence = (line: string) => line.trimStart().startsWith('```')
const isTable = (lines: string[]) => lines.length > 2 && lines.every((line) => line.startsWith('|'))
const isCode = (lines: string[]) =>
  isFence(lines[0]) && isFence(lines[lines.length - 1]) && lines.filter(isFence).length === 2

function paragraphs(text: string): string[] {
  const blocks: string[] = []
  let current: string[] = []
  let inCode = false
  for (const line of text.split('\n')) {
    if (isFence(line)) inCode = !inCode
    if (line.trim() || inCode) {
      current.push(line)
    } else if (current.length) {
      blocks.push(current.join('\n'))
      current = []
    }
  }
  if (current.length) blocks.push(current.join('\n'))
  return blocks
}

function lineUnits(lines: string[]): string[] {
  const units: string[] = []
  let code: string[] | null = null
  for (const line of lines) {
    if (code) {
      code.push(line)
      if (isFence(line)) {
        units.push(code.join('\n'))
        code = null
      }
    } else if (isFence(line)) {
      code = [line]
    } else {
      units.push(line)
    }
  }
  return code ? [...units, ...code] : units
}

function splitBlock(block: string, limit = MAX_CHARS): string[] {
  if (block.length <= limit) return [block]
  const lines = block.split('\n')
  if (lines.length === 1) return block.match(new RegExp(`.{1,${limit}}`, 'gs')) ?? []
  const [top, bottom] = isTable(lines) ? [2, 0] : isCode(lines) ? [1, 1] : [0, 0]
  const head = lines
    .slice(0, top)
    .map((line) => `${line}\n`)
    .join('')
  const tail = lines
    .slice(lines.length - bottom)
    .map((line) => `\n${line}`)
    .join('')
  const room = limit - head.length - tail.length
  if (room < limit / 2)
    return pack(
      lines.flatMap((line) => splitBlock(line, limit)),
      '\n',
      limit
    )
  const units = top ? lines.slice(top, lines.length - bottom) : lineUnits(lines)
  return pack(
    units.flatMap((unit) => splitBlock(unit, room)),
    '\n',
    room
  ).map((part) => head + part + tail)
}

const opens = (block: string) => block.startsWith('|') || isFence(block)
const leadsInto = (block: string, next: string) =>
  !block.includes('\n') && !opens(block) && (opens(next) || block.endsWith(':'))

function together(blocks: string[]): string[] {
  const units: string[] = []
  for (const block of blocks.toReversed()) {
    const next = units[0]
    const joined = `${block}\n\n${next}`
    if (next === undefined || !leadsInto(block, next)) {
      units.unshift(block)
    } else if (joined.length <= MAX_CHARS) {
      units[0] = joined
    } else if (block.length <= MIN_CHARS && opens(next)) {
      const [first, ...rest] = splitBlock(next, MAX_CHARS - block.length - 2)
      units.splice(0, 1, `${block}\n\n${first}`, ...rest)
    } else {
      units.unshift(block)
    }
  }
  return units
}

const split = (text: string) =>
  pack(
    together(paragraphs(text)).flatMap((block) => splitBlock(block)),
    '\n\n',
    MAX_CHARS
  )

export function chunkSections(sections: Section[]): Chunk[] {
  const merged: Section[] = []
  for (const section of sections) {
    const previous = merged[merged.length - 1]
    const joined = previous ? `${previous.text}\n\n**${section.heading}**\n\n${section.text}` : ''
    if (
      previous &&
      previous.pageUrl === section.pageUrl &&
      (previous.text.length < MIN_CHARS || section.text.length < MIN_CHARS) &&
      joined.length <= MAX_CHARS
    ) {
      merged[merged.length - 1] = { ...previous, text: joined }
    } else {
      merged.push(section)
    }
  }

  return merged.flatMap(({ pageUrl, url, pageTitle, heading, text }) => {
    const title = heading ? `${pageTitle} > ${heading}` : pageTitle
    return split(text).map((part, i) => ({
      url,
      pageUrl,
      title: i ? `${title} (part ${i + 1})` : title,
      text: part
    }))
  })
}
