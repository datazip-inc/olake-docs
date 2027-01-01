import React, { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { IconContext } from 'react-icons'
import { PiArrowClockwise, PiClockCounterClockwise, PiPlus, PiSparkle, PiX } from 'react-icons/pi'
import { AskForm } from './AskForm'
import { closeCaptcha } from './captcha'
import { ANSWER_BUTTON, ASSISTANT_BUBBLE, ChatTurn } from './ChatTurn'
import { HistoryList } from './HistoryList'
import { MAX_QUESTION_CHARS } from './limits'
import { MarkdownContent } from './Markdown'
import { redactSecrets } from './redact'
import { useAskOlake } from './useAskOlake'
import type { MoveHandle } from './useMove'
import { useResize } from './useResize'

const SUGGESTIONS = [
  'How do I set up Postgres CDC on Amazon RDS?',
  'How does OLake handle schema changes?',
  'Which compaction types does OLake Fusion offer?'
]

const WELCOME = "Hi! I'm **Ask OLake**. Ask me anything about OLake."

const HEADER_BUTTON =
  'flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[6px] border-0 ' +
  'bg-transparent text-olake-muted hover:bg-olake-surface hover:text-olake-ink'

const DECORATIVE_ICONS = { attr: { 'aria-hidden': true } }

const LOG_PADDING_PX = 14
const NEAR_BOTTOM_PX = 60
const SAME_PLACE_PX = 2

type ChatPanelProps = {
  apiUrl: string
  captchaSiteKey: string
  isOpen: boolean
  isMobile: boolean
  moveHandle: MoveHandle
  onClose: () => void
}

function Panel({ apiUrl, captchaSiteKey, isOpen, isMobile, moveHandle, onClose }: ChatPanelProps) {
  const captchaRef = useRef<HTMLDivElement>(null)
  const {
    turns,
    isLoading,
    error,
    ask,
    stop,
    vote,
    conversations,
    newChat,
    openConversation,
    removeConversation
  } = useAskOlake(apiUrl, captchaSiteKey, captchaRef)

  const [showHistory, setShowHistory] = useState(false)
  const [chatKey, setChatKey] = useState(0)
  const { size, handle } = useResize()

  const logRef = useRef<HTMLDivElement>(null)
  const lastQuestionRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const follow = useRef<'question' | 'bottom' | 'none'>('question')
  const scrolledTo = useRef(0)
  const turnCount = useRef(0)
  const onLogScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const log = e.currentTarget
    if (Math.abs(log.scrollTop - scrolledTo.current) < SAME_PLACE_PX) return
    const toBottom = log.scrollHeight - log.scrollTop - log.clientHeight
    follow.current = toBottom < NEAR_BOTTOM_PX ? 'bottom' : 'none'
  }
  useEffect(() => {
    const log = logRef.current
    if (turns.length > turnCount.current) follow.current = 'question'
    turnCount.current = turns.length
    if (!log || showHistory || follow.current === 'none') return
    const bottom = log.scrollHeight - log.clientHeight
    const question = follow.current === 'question' && lastQuestionRef.current
    const questionTop = question
      ? question.getBoundingClientRect().top -
        log.getBoundingClientRect().top +
        log.scrollTop -
        LOG_PADDING_PX
      : bottom
    scrolledTo.current = Math.min(bottom, questionTop)
    log.scrollTop = scrolledTo.current
  }, [turns, isLoading, error, isOpen, showHistory])

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
    else closeCaptcha()
  }, [isOpen, chatKey])

  const sendQuestion = (text: string): boolean => {
    const cleaned = redactSecrets(text.trim()).slice(0, MAX_QUESTION_CHARS)
    if (!cleaned || isLoading) return false
    setShowHistory(false)
    ask(cleaned)
    return true
  }

  const switchTo = (conversationId?: string) => {
    if (conversationId) openConversation(conversationId)
    else newChat()
    setShowHistory(false)
    setChatKey((key) => key + 1)
  }

  const panelStyle = useMemo(
    () =>
      isMobile
        ? { position: 'fixed' as const, inset: 0, width: '100%', height: '100%' }
        : { width: size.w, height: size.h },
    [isMobile, size]
  )

  if (!isOpen) return null

  const lastTurn = turns[turns.length - 1]
  const isWaitingForFirstWords = isLoading && !lastTurn?.answer
  const failedQuestion = lastTurn && !lastTurn.id && !lastTurn.stopped ? lastTurn.question : ''

  return (
    <div
      role='dialog'
      aria-label='Ask OLake'
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      style={panelStyle}
      className={clsx(
        'ph-no-capture',
        isMobile
          ? 'z-[10000] flex flex-col overflow-hidden bg-olake-surface'
          : 'relative flex max-h-[calc(100vh-104px)] max-w-[calc(100vw-40px)] flex-col ' +
              'overflow-hidden rounded-[16px] border border-solid border-olake-line bg-olake-surface ' +
              'shadow-[var(--olake-shadow-menu)] transition-shadow'
      )}
    >
      {!isMobile && (
        <button
          type='button'
          aria-label='Resize chat (drag, or click to toggle expanded view)'
          title='Drag to resize, click to expand'
          {...handle}
          className='absolute top-0 left-0 z-[1] h-[22px] w-[22px] cursor-nwse-resize touch-none border-0 bg-transparent p-0 text-olake-muted hover:text-olake-ink'
        >
          <svg viewBox='0 0 22 22' width='22' height='22' aria-hidden='true' className='block'>
            <path
              d='M6 14 L14 6 M6 10 L10 6'
              stroke='currentColor'
              strokeWidth='1.5'
              strokeLinecap='round'
            />
          </svg>
        </button>
      )}

      <div
        {...(isMobile ? undefined : moveHandle)}
        className={clsx(
          'flex shrink-0 items-center justify-between border-0 border-b border-solid border-olake-line bg-olake-surface-alt py-[10px] pr-[14px] pl-[26px]',
          !isMobile && 'cursor-grab touch-none'
        )}
      >
        <div className='flex items-center gap-[6px]'>
          <PiSparkle className='text-olake-blue' size={16} />
          <p className='m-0 text-[14px] font-semibold text-olake-ink'>Ask OLake</p>
        </div>
        <div className='flex items-center gap-[4px]'>
          <button
            type='button'
            onClick={() => switchTo()}
            className={HEADER_BUTTON}
            title='New chat'
            aria-label='New chat'
          >
            <PiPlus size={16} />
          </button>
          <button
            type='button'
            onClick={() => setShowHistory(!showHistory)}
            className={clsx(HEADER_BUTTON, showHistory && 'bg-olake-surface text-olake-ink')}
            title='Chat history'
            aria-label='Chat history'
            aria-pressed={showHistory}
          >
            <PiClockCounterClockwise size={16} />
          </button>
          <button
            type='button'
            onClick={onClose}
            className={HEADER_BUTTON}
            title='Close assistant'
            aria-label='Close assistant'
          >
            <PiX size={16} />
          </button>
        </div>
      </div>

      {showHistory && (
        <HistoryList
          conversations={conversations}
          onOpen={switchTo}
          onRemove={removeConversation}
        />
      )}

      <div
        ref={logRef}
        onScroll={onLogScroll}
        aria-live='polite'
        aria-busy={isLoading}
        className={clsx(
          'flex-1 overflow-y-auto overscroll-contain px-[16px] py-[14px]',
          showHistory && 'hidden'
        )}
      >
        <div key={chatKey} className='flex flex-col gap-[14px]'>
          <div className={clsx(ASSISTANT_BUBBLE, 'text-olake-text')}>
            <MarkdownContent text={WELCOME} />
            {turns.length === 0 && (
              <div className='mt-[4px] flex flex-col gap-[5px]'>
                <p className='m-0 text-[11.5px] font-medium text-olake-muted'>
                  Suggested questions:
                </p>
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type='button'
                    onClick={() => sendQuestion(suggestion)}
                    className='cursor-pointer rounded-[7px] border border-solid border-olake-line bg-olake-surface px-[9px] py-[4px] text-left text-[12px] text-olake-ink transition-colors hover:border-olake-blue hover:text-olake-blue'
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          {turns.map((turn, i) => {
            const isLast = i === turns.length - 1
            return (
              <ChatTurn
                key={i}
                turn={turn}
                isLast={isLast}
                onVote={vote}
                questionRef={isLast ? lastQuestionRef : undefined}
              />
            )
          })}

          {isWaitingForFirstWords && (
            <div className='self-start rounded-[12px] border border-solid border-olake-line bg-olake-surface-alt px-[12px] py-[8px] text-[13px] text-olake-muted'>
              <span className='inline-flex items-center gap-[6px]'>
                <PiSparkle className='animate-spin text-olake-blue' size={14} />
                Searching OLake documentation...
              </span>
            </div>
          )}

          {error && !isLoading && (
            <div className={clsx(ASSISTANT_BUBBLE, 'flex items-start gap-[8px] text-olake-danger')}>
              <p className='m-0 flex-1 leading-[1.5]'>{error}</p>
              {failedQuestion && (
                <button
                  type='button'
                  aria-label='Try again'
                  title='Try again'
                  className={clsx(ANSWER_BUTTON, 'shrink-0 cursor-pointer text-olake-muted')}
                  onClick={() => sendQuestion(failedQuestion)}
                >
                  <PiArrowClockwise size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <AskForm
        key={chatKey}
        isLoading={isLoading}
        onSend={sendQuestion}
        onStop={stop}
        inputRef={inputRef}
        captchaRef={captchaRef}
      />
    </div>
  )
}

export default function ChatPanel(props: ChatPanelProps) {
  return (
    <IconContext.Provider value={DECORATIVE_ICONS}>
      <Panel {...props} />
    </IconContext.Provider>
  )
}
