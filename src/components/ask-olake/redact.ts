const SECRET_WORD = 'pass|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key'

const SECRET_KEY = `(?=[\\w.-]*(?:${SECRET_WORD}))[\\w.-]+`

const ASSIGNED = new RegExp(
  `(^|[^\\w.-])(${SECRET_KEY}["']?\\s*(?:=\\s*|:\\s*(?=["'])))("[^"\\n]*"|'[^'\\n]*'|["']?[^\\s"',;]{3,})`,
  'gi'
)

const LINE = new RegExp(`^([ \\t]*)(${SECRET_KEY}:[ \\t]*)([^\\s"',;]{3,})[ \\t]*$`, 'gim')

const URL_PASSWORD = /(^|[^a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):[^\s/]+@(?=[^\s@/])/gi

const KNOWN_KEY =
  /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[abpr]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g

const NOT_A_SECRET = /^(?:\d{1,6}|true|false|null|none|<[^>]*>?)$/i

const QUOTED = /^(["']?)(.*?)(["']?)$/

function maskValue(match: string, before: string, key: string, value: string): string {
  const [, opening, text, closing] = QUOTED.exec(value)!
  if (text.length < 3 || NOT_A_SECRET.test(text)) return match
  return `${before}${key}${opening}[redacted]${closing}`
}

export function redactSecrets(text: string): string {
  return text
    .replace(URL_PASSWORD, '$1$2:[redacted]@')
    .replace(ASSIGNED, maskValue)
    .replace(LINE, maskValue)
    .replace(KNOWN_KEY, '[redacted]')
}
