import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import useDocusaurusContext from '@docusaurus/useDocusaurusContext'
import { PiChatCircleDots } from 'react-icons/pi'

const loadChatPanel = () => lazy(() => import('./ChatPanel'))

class PanelBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

const BUTTON =
  'lk-press flex h-[52px] w-[52px] items-center justify-center rounded-[999px] border border-solid ' +
  'border-olake-btn-border bg-olake-blue text-olake-on-blue shadow-[var(--olake-shadow-menu)] ' +
  'transition-all hover:bg-olake-blue-hover hover:scale-105 active:scale-95'

function useIsMobile() {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const check = () => setMobile(window.innerWidth < 640)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  return mobile
}

export default function AskOlake() {
  const { siteConfig } = useDocusaurusContext()
  const apiUrl = (siteConfig.customFields?.askOlakeApiUrl as string) || ''
  const captchaSiteKey = (siteConfig.customFields?.askOlakeCaptchaSiteKey as string) || ''

  const [isOpen, setIsOpen] = useState(false)
  const [hasOpened, setHasOpened] = useState(false)
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)
  const isMobile = useIsMobile()
  const [isReady, setIsReady] = useState(false)
  useEffect(() => setIsReady(true), [])

  const open = useCallback(() => {
    setHasOpened(true)
    setIsOpen(true)
  }, [])
  const close = useCallback(() => setIsOpen(false), [])
  const ask = useCallback(
    (question: string) => {
      open()
      if (question && question.trim()) setPendingQuestion(question.trim())
    },
    [open]
  )
  const clearPendingQuestion = useCallback(() => setPendingQuestion(null), [])

  const [ChatPanel, setChatPanel] = useState(loadChatPanel)
  const onPanelError = useCallback(() => {
    setIsOpen(false)
    setHasOpened(false)
    setPendingQuestion(null)
    setChatPanel(loadChatPanel)
  }, [])

  const buttonRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !isOpen) buttonRef.current?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  useEffect(() => {
    if (!apiUrl) return
    ;(window as any).AskOLake = { open, close, ask }
    return () => {
      delete (window as any).AskOLake
    }
  }, [apiUrl, open, close, ask])

  useEffect(() => {
    if (!apiUrl) return
    const root = document.documentElement
    root.setAttribute('data-ask-olake', '')
    return () => root.removeAttribute('data-ask-olake')
  }, [apiUrl])

  if (!apiUrl || !isReady) return null

  return (
    <div
      className={clsx(
        'fixed print:hidden',
        isOpen ? 'z-[250]' : 'z-[39]',
        isMobile ? 'right-[16px] bottom-[16px]' : 'right-[20px] bottom-[20px]',
        !isMobile && 'flex flex-col items-end gap-[12px]'
      )}
    >
      {hasOpened && (
        <PanelBoundary onError={onPanelError}>
          <Suspense fallback={null}>
            <ChatPanel
              apiUrl={apiUrl}
              captchaSiteKey={captchaSiteKey}
              isOpen={isOpen}
              isMobile={isMobile}
              onClose={close}
              pendingQuestion={pendingQuestion}
              onPendingQuestionHandled={clearPendingQuestion}
            />
          </Suspense>
        </PanelBoundary>
      )}

      {(!isOpen || !isMobile) && (
        <button
          ref={buttonRef}
          type='button'
          aria-label={isOpen ? 'Close AskOlake' : 'Open AskOlake'}
          aria-expanded={isOpen}
          className={BUTTON}
          onClick={isOpen ? close : open}
        >
          <PiChatCircleDots size={24} aria-hidden='true' />
        </button>
      )}
    </div>
  )
}
