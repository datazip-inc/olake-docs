import React, { useEffect, useRef, useState } from 'react'
import { Highlight, themes } from 'prism-react-renderer'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PiCheck, PiCopy } from 'react-icons/pi'
import { copyText } from '@site/src/lib/utils'

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  yml: 'yaml',
  sh: 'bash',
  shell: 'bash',
  conf: 'ini',
  toml: 'ini',
  hcl: 'json',
  dockerfile: 'docker'
}

const COPIED_MS = 2000
const OUR_LINK = /^https:\/\/(?:(?:[\w-]+\.)*olake\.io(?:[/?#]|$)|github\.com\/datazip-inc\/)/

function useSiteTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  useEffect(() => {
    const root = document.documentElement
    const read = () => setTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return theme
}

export function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = (text: string) => {
    copyText(text).then((ok) => {
      if (!ok) return
      window.clearTimeout(timer.current)
      setCopied(true)
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS)
    })
  }
  return [copied, copy]
}

function CodeSnippet({ lang, code }: { lang: string; code: string }) {
  const [copied, copy] = useCopy()
  const prismTheme = useSiteTheme() === 'dark' ? themes.vsDark : themes.vsLight
  const resolvedLang = LANG_ALIASES[lang.toLowerCase()] || lang.toLowerCase() || 'text'

  return (
    <div className='olake-code my-[8px] overflow-hidden rounded-[8px] border border-solid border-olake-line'>
      <div className='flex items-center justify-between border-0 border-b border-solid border-olake-line bg-olake-surface-muted px-[10px] py-[6px] text-[11px] text-olake-muted'>
        <span className='font-mono uppercase'>{lang || 'text'}</span>
        <button
          type='button'
          onClick={() => copy(code)}
          className='flex cursor-pointer items-center gap-[4px] rounded-[4px] border-0 bg-transparent px-[6px] py-[2px] text-olake-muted hover:text-olake-ink'
          aria-label='Copy code'
        >
          {copied ? <PiCheck size={13} className='text-olake-blue' /> : <PiCopy size={13} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <Highlight theme={prismTheme} code={code} language={resolvedLang}>
        {({ style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className='m-0 overflow-x-auto p-[10px] font-mono text-[12.5px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap'
            style={{ ...style, backgroundColor: 'transparent' }}
          >
            {tokens.map((line, li) => (
              <div key={li} {...getLineProps({ line })}>
                {line.map((token, ti) => (
                  <span key={ti} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  )
}

const MARKDOWN_COMPONENTS = {
  img: () => null,
  p: ({ children, node: _node, ...props }: any) => (
    <p className='m-0 mb-[6px] leading-[1.55]' {...props}>
      {children}
    </p>
  ),
  li: ({ children, node: _node, ...props }: any) => (
    <li className='mb-[3px] leading-[1.5]' {...props}>
      {children}
    </li>
  ),
  ul: ({ children, node: _node, ...props }: any) => (
    <ul className='m-0 mb-[6px] list-disc pl-[18px]' {...props}>
      {children}
    </ul>
  ),
  ol: ({ children, node: _node, ...props }: any) => (
    <ol className='m-0 mb-[6px] list-decimal pl-[18px]' {...props}>
      {children}
    </ol>
  ),
  strong: ({ children, node: _node, ...props }: any) => (
    <strong className='font-semibold text-olake-ink' {...props}>
      {children}
    </strong>
  ),
  a: ({ href, children, node: _node, ...props }: any) =>
    OUR_LINK.test(href ?? '') ? (
      <a
        {...props}
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        className='text-olake-blue hover:underline'
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  code: ({ className, children, node: _node, ...props }: any) => {
    const match = /language-(\w+)/.exec(className || '')
    const isBlock = match || (typeof children === 'string' && children.includes('\n'))
    if (isBlock) {
      return <CodeSnippet lang={match?.[1] || ''} code={String(children).replace(/\n$/, '')} />
    }
    return (
      <code
        className='rounded-[4px] bg-olake-surface-muted px-[4px] py-[1px] font-mono text-[12.5px] text-olake-ink'
        {...props}
      >
        {children}
      </code>
    )
  },
  pre: ({ children }: any) => <>{children}</>,
  h3: ({ children, node: _node, ...props }: any) => (
    <h3 className='m-0 mt-[8px] mb-[4px] text-[13.5px] font-semibold text-olake-ink' {...props}>
      {children}
    </h3>
  ),
  h4: ({ children, node: _node, ...props }: any) => (
    <h4 className='m-0 mt-[6px] mb-[3px] text-[13px] font-semibold text-olake-ink' {...props}>
      {children}
    </h4>
  ),
  table: ({ children, node: _node, ...props }: any) => (
    <div className='my-[8px] overflow-x-auto rounded-[8px] border border-solid border-olake-line'>
      <table className='m-0 table w-full border-collapse text-[12.5px]' {...props}>
        {children}
      </table>
    </div>
  ),
  th: ({ children, node: _node, ...props }: any) => (
    <th
      className='border-0 border-b border-solid border-olake-line bg-olake-surface-muted px-[10px] py-[6px] text-left text-[12px] font-semibold'
      {...props}
    >
      {children}
    </th>
  ),
  td: ({ children, node: _node, ...props }: any) => (
    <td className='border-0 border-b border-solid border-olake-line px-[10px] py-[5px]' {...props}>
      {children}
    </td>
  ),
  hr: () => <hr className='my-[10px] border-0 border-t border-solid border-olake-line' />
}

const REMARK_PLUGINS = [remarkGfm]

export const MarkdownContent = React.memo(function MarkdownContent({ text }: { text: string }) {
  return (
    <Markdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>
      {text}
    </Markdown>
  )
})
