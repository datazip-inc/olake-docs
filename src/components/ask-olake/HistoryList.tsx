import React from 'react'
import { PiTrash } from 'react-icons/pi'
import type { Conversation } from './conversations'

const WHERE_CHATS_GO =
  'This list is kept in this browser. Questions and answers are also sent to an AI model and stored by OLake.'

function ago(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`
  return new Date(time).toLocaleDateString()
}

type HistoryListProps = {
  conversations: Conversation[]
  onOpen: (conversationId: string) => void
  onRemove: (conversationId: string) => void
}

export function HistoryList({ conversations, onOpen, onRemove }: HistoryListProps) {
  return (
    <div className='flex-1 overflow-y-auto px-[16px] py-[14px]'>
      <p className='m-0 mb-[10px] text-[12px] text-olake-muted'>
        {conversations.length ? WHERE_CHATS_GO : `No saved chats yet. ${WHERE_CHATS_GO}`}
      </p>
      <ul className='m-0 flex list-none flex-col gap-[6px] p-0'>
        {conversations.map(({ id, updated, turns }) => (
          <li
            key={id}
            className='flex items-center gap-[4px] rounded-[8px] border border-solid border-olake-line bg-olake-surface transition-colors hover:border-olake-blue'
          >
            <button
              type='button'
              onClick={() => onOpen(id)}
              className='flex min-w-0 flex-1 cursor-pointer flex-col gap-[2px] border-0 bg-transparent px-[10px] py-[7px] text-left'
            >
              <span className='truncate text-[13px] text-olake-ink'>{turns[0].question}</span>
              <span className='text-[11px] text-olake-muted'>
                {turns.length} {turns.length === 1 ? 'question' : 'questions'} · {ago(updated)}
              </span>
            </button>
            <button
              type='button'
              onClick={() => onRemove(id)}
              className='mr-[6px] flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[6px] border-0 bg-transparent text-olake-muted hover:text-olake-danger'
              title='Delete chat'
              aria-label={`Delete chat: ${turns[0].question}`}
            >
              <PiTrash size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
