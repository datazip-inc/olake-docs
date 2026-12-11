import React, { useState } from 'react'
import clsx from 'clsx'
import {
  PiBookOpen,
  PiChatCircle,
  PiCheck,
  PiCopy,
  PiGitBranch,
  PiGithubLogo,
  PiLink,
  PiSlackLogo,
  PiThumbsDown,
  PiThumbsDownFill,
  PiThumbsUp,
  PiThumbsUpFill
} from 'react-icons/pi'
import type { Source, Turn } from './conversations'
import { MarkdownContent, useCopy } from './Markdown'

const FEEDBACK_REASONS = [
  'Wrong Answer',
  'Incorrect Code',
  'Outdated Info',
  'Missing Steps',
  'Other'
]

export const ANSWER_BUTTON =
  'flex h-[24px] w-[24px] items-center justify-center rounded-[5px] border-0 bg-transparent ' +
  'hover:bg-olake-surface'

export const ASSISTANT_BUBBLE =
  'flex flex-col gap-[8px] rounded-[12px] px-[14px] py-[10px] text-[13.5px] self-start border ' +
  'border-solid border-olake-line bg-olake-surface-alt max-w-[92%]'

const CHIP_LINK =
  'inline-flex items-center gap-[5px] rounded-[7px] border border-solid border-olake-line ' +
  'bg-olake-surface px-[10px] py-[5px] text-[12px] text-olake-ink transition-colors ' +
  'hover:border-olake-blue hover:text-olake-blue'

type SourceLabel = { label: string; icon: typeof PiBookOpen }

const DOCS: SourceLabel = { label: 'Docs', icon: PiBookOpen }
const REPO: SourceLabel = { label: 'Repo', icon: PiGitBranch }
const OTHER_SOURCE: SourceLabel = { label: 'Link', icon: PiLink }
const SOURCE_LABELS: Record<string, SourceLabel> = {
  doc: DOCS,
  pair: DOCS,
  runbook: DOCS,
  blog: { label: 'Blog', icon: PiBookOpen },
  compare: { label: 'Compare', icon: PiBookOpen },
  learn: { label: 'Learn', icon: PiBookOpen },
  issue: { label: 'Issue', icon: PiChatCircle },
  repo: REPO,
  code: REPO,
  release: REPO
}

function SourceChips({ sources }: { sources: Source[] }) {
  const links = sources.filter((source) => /^https?:\/\//i.test(source.url))
  if (!links.length) return null
  return (
    <div className='mt-[4px] flex flex-wrap gap-[6px] border-0 border-t border-solid border-olake-line pt-[8px]'>
      {links.map(({ url, title, kind }, i) => {
        const { label, icon: Icon } = SOURCE_LABELS[kind ?? ''] ?? OTHER_SOURCE
        return (
          <a
            key={url}
            href={url}
            target='_blank'
            rel='noopener noreferrer'
            title={title}
            className='inline-flex items-center gap-[4px] rounded-full border border-solid border-olake-line bg-olake-surface px-[8px] py-[2px] text-[11.5px] text-olake-ink transition-colors hover:border-olake-blue hover:text-olake-blue'
          >
            <span className='font-semibold text-olake-blue'>[{i + 1}]</span>
            <Icon size={11} className='text-olake-muted' />
            <span className='text-[10px] font-medium text-olake-muted'>{label}</span>
            <span className='max-w-[160px] truncate'>{title || url}</span>
          </a>
        )
      })}
    </div>
  )
}

function EscalationLinks({ question }: { question: string }) {
  const issueUrl =
    'https://github.com/datazip-inc/olake-go/issues/new?title=' +
    encodeURIComponent(question.slice(0, 120) || 'Question') +
    '&body=' +
    encodeURIComponent(
      'I asked AskOlake but it could not find the answer.\n\n**Question:** ' +
        question.slice(0, 1500) +
        '\n\n**Expected:** (describe what you need)'
    )
  return (
    <div className='mt-[4px] flex flex-wrap gap-[6px] border-0 border-t border-solid border-olake-line pt-[8px]'>
      <a
        href='https://olake.io/slack/'
        target='_blank'
        rel='noopener noreferrer'
        className={CHIP_LINK}
      >
        <PiSlackLogo size={14} className='text-olake-muted' />
        <span>Ask in Slack</span>
      </a>
      <a href={issueUrl} target='_blank' rel='noopener noreferrer' className={CHIP_LINK}>
        <PiGithubLogo size={14} className='text-olake-muted' />
        <span>Open Issue</span>
      </a>
    </div>
  )
}

const withoutFences = (markdown: string) =>
  markdown.replace(/```[^\n]*\n[\s\S]*?```/g, (block) => block.split('\n').slice(1, -1).join('\n'))

type ChatTurnProps = {
  turn: Turn
  isLast: boolean
  onVote: (id: string, value: 1 | -1, reason?: string) => void
  questionRef?: React.Ref<HTMLDivElement>
}

export const ChatTurn = React.memo(function ChatTurn({
  turn,
  isLast,
  onVote,
  questionRef
}: ChatTurnProps) {
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)
  const [copied, copy] = useCopy()
  const { id, vote } = turn

  return (
    <>
      <div
        ref={questionRef}
        className='flex max-w-[85%] flex-col gap-[8px] self-end rounded-[12px] bg-olake-blue px-[14px] py-[10px] text-[13.5px] text-olake-on-blue'
      >
        <p className='m-0 leading-[1.5]'>{turn.question}</p>
      </div>

      {turn.answer && (
        <div className={clsx(ASSISTANT_BUBBLE, 'text-olake-text')}>
          <MarkdownContent text={turn.answer} />

          {id && <SourceChips sources={turn.sources} />}

          {turn.uncertain && isLast && <EscalationLinks question={turn.question} />}

          {id && (
            <div className='-mb-[2px] -ml-[4px] flex items-center gap-[2px]'>
              <button
                type='button'
                onClick={() => copy(withoutFences(turn.answer))}
                className={clsx(
                  ANSWER_BUTTON,
                  'cursor-pointer text-olake-muted hover:text-olake-ink'
                )}
                title={copied ? 'Copied' : 'Copy answer'}
                aria-label='Copy answer'
              >
                {copied ? <PiCheck size={14} className='text-olake-blue' /> : <PiCopy size={14} />}
              </button>
              <button
                type='button'
                onClick={() => onVote(id, 1)}
                disabled={vote !== null}
                className={clsx(
                  ANSWER_BUTTON,
                  vote === 1 ? 'text-olake-blue' : 'text-olake-muted',
                  vote === null && 'cursor-pointer hover:text-olake-blue'
                )}
                title='Helpful'
                aria-label='Helpful'
                aria-pressed={vote === 1}
              >
                {vote === 1 ? <PiThumbsUpFill size={14} /> : <PiThumbsUp size={14} />}
              </button>
              <button
                type='button'
                onClick={() => setIsFeedbackOpen(!isFeedbackOpen)}
                disabled={vote !== null}
                className={clsx(
                  ANSWER_BUTTON,
                  vote === -1 ? 'text-olake-danger' : 'text-olake-muted',
                  vote === null && 'cursor-pointer hover:text-olake-danger'
                )}
                title='Not helpful'
                aria-label='Not helpful'
                aria-pressed={vote === -1}
              >
                {vote === -1 ? <PiThumbsDownFill size={14} /> : <PiThumbsDown size={14} />}
              </button>
            </div>
          )}

          {id && isFeedbackOpen && !vote && (
            <div className='flex flex-col gap-[6px] rounded-[8px] border border-solid border-olake-line bg-olake-surface p-[8px] text-[12px]'>
              <span className='font-medium text-olake-ink'>What was the issue?</span>
              <div className='flex flex-wrap gap-[4px]'>
                {FEEDBACK_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type='button'
                    onClick={() => {
                      onVote(id, -1, reason)
                      setIsFeedbackOpen(false)
                    }}
                    className='cursor-pointer rounded-[6px] border border-solid border-olake-line bg-olake-surface-alt px-[8px] py-[3px] text-olake-ink hover:border-olake-blue hover:text-olake-blue'
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
})
