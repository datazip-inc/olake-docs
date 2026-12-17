import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import useDocusaurusContext from '@docusaurus/useDocusaurusContext'
import { PiChatCircleDots } from 'react-icons/pi'
import { useMove } from './useMove'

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
  'lk-press flex h-[52px] w-[52px] touch-none items-center justify-center rounded-[999px] border border-solid ' +
  'border-olake-btn-border bg-olake-blue text-olake-on-blue shadow-[var(--olake-shadow-menu)] ' +
  'transition-all hover:bg-olake-blue-hover hover:scale-105 active:scale-95'

const MOBILE_BELOW_PX = 640
const MOBILE_MARGIN_PX = 16
const DESKTOP_MARGIN_PX = 20

function useIsMobile() {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const check = () => setMobile(window.innerWidth < MOBILE_BELOW_PX)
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
  const isMobile = useIsMobile()
  const [isReady, setIsReady] = useState(false)
  useEffect(() => setIsReady(true), [])
  const move = useMove(isMobile ? MOBILE_MARGIN_PX : DESKTOP_MARGIN_PX, isOpen)

  const openChat = useCallback(() => {
    setHasOpened(true)
    setIsOpen(true)
  }, [])
  const closeChat = useCallback(() => setIsOpen(false), [])

  const [ChatPanel, setChatPanel] = useState(loadChatPanel)
  const onPanelError = useCallback(() => {
    setIsOpen(false)
    setHasOpened(false)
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
    const root = document.documentElement
    root.setAttribute('data-ask-olake', '')
    return () => root.removeAttribute('data-ask-olake')
  }, [apiUrl])

  if (!apiUrl || !isReady) return null

  return (
    <div
      ref={move.boxRef}
      style={move.position}
      className={clsx(
        'fixed print:hidden',
        isOpen ? 'z-[250]' : move.isOverNavbar ? 'z-[201]' : 'z-[39]',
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
              moveHandle={move.handle}
              onClose={closeChat}
            />
          </Suspense>
        </PanelBoundary>
      )}

      {(!isOpen || !isMobile) && (
        <button
          ref={buttonRef}
          type='button'
          aria-label={isOpen ? 'Close Ask OLake' : 'Open Ask OLake'}
          aria-expanded={isOpen}
          className={BUTTON}
          {...move.handle}
          onClick={(e) => {
            if (!move.endsMove(e)) (isOpen ? closeChat : openChat)()
          }}
        >
          <PiChatCircleDots size={24} aria-hidden='true' />
        </button>
      )}
    </div>
  )
}
