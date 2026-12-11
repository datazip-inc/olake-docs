import React, { useState, type RefObject } from 'react'
import { PiPaperPlaneRight, PiStopFill } from 'react-icons/pi'
import { MAX_QUESTION_CHARS } from './limits'

type AskFormProps = {
  isLoading: boolean
  onSend: (question: string) => boolean
  onStop: () => void
  inputRef: RefObject<HTMLInputElement | null>
  captchaRef: RefObject<HTMLDivElement | null>
}

export function AskForm({ isLoading, onSend, onStop, inputRef, captchaRef }: AskFormProps) {
  const [question, setQuestion] = useState('')

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (onSend(question)) setQuestion('')
      }}
      className='flex shrink-0 flex-col border-0 border-t border-solid border-olake-line'
    >
      <div ref={captchaRef} />
      <div className='flex items-center gap-[8px] p-[12px]'>
        <input
          ref={inputRef}
          type='text'
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder='Ask about connectors, CDC, Iceberg, Fusion...'
          aria-label='Ask a question'
          readOnly={isLoading}
          maxLength={MAX_QUESTION_CHARS}
          className='h-[38px] flex-1 rounded-[8px] border border-solid border-olake-btn-border bg-olake-surface px-[12px] text-[13.5px] text-olake-ink outline-none focus:border-olake-blue focus:shadow-none focus-visible:outline-none'
        />
        {isLoading ? (
          <button
            type='button'
            onClick={onStop}
            aria-label='Stop answering'
            title='Stop answering'
            className='lk-press flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[8px] bg-olake-blue text-olake-on-blue transition-colors hover:bg-olake-blue-hover'
          >
            <PiStopFill size={16} />
          </button>
        ) : (
          <button
            type='submit'
            aria-label='Send question'
            disabled={!question.trim()}
            className='lk-press flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[8px] bg-olake-blue text-olake-on-blue transition-colors hover:bg-olake-blue-hover disabled:cursor-not-allowed disabled:opacity-50'
          >
            <PiPaperPlaneRight size={16} />
          </button>
        )}
      </div>
    </form>
  )
}
