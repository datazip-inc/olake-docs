const SECRET_KEY =
  '[\\w.-]*(?:pass(?:word|wd)?|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[\\w.-]*'

const NOT_A_SECRET = /^(?:\d+|true|false|null|none|<[^>]*>?)$/i

function maskValue(match: string, prefix: string, value: string): string {
  return NOT_A_SECRET.test(value) ? match : `${prefix}[redacted]`
}

export function redactSecrets(text: string): string {
  return text
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):[^\s/]+@(?=[^\s@/])/gi, '$1:[redacted]@')
    .replace(
      new RegExp(`(${SECRET_KEY}["']?\\s*(?:=\\s*["']?|:\\s*["']))([^\\s"',;]{3,})`, 'gi'),
      maskValue
    )
    .replace(new RegExp(`^(\\s*${SECRET_KEY}:[ \\t]*)([^\\s"',;]{3,})[ \\t]*$`, 'gim'), maskValue)
    .replace(
      /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[abpr]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g,
      '[redacted]'
    )
}
