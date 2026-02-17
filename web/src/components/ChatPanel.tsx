import { useRef, useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useStore } from '../store'
import { streamChat } from '../api'
import type { Message } from '../types'

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function renderContent(content: string) {
  const parts = content.split(/(```[\s\S]*?```)/g)
  return parts.map((part, i) => {
    if (part.startsWith('```')) {
      const lines = part.split('\n')
      const code = lines.slice(1, -1).join('\n')
      return (
        <pre key={i} className="bg-gray-950 rounded p-3 mt-2 mb-2 overflow-x-auto text-sm text-green-400 font-mono">
          {code}
        </pre>
      )
    }
    const inlineParts = part.split(/(`[^`]+`)/g)
    return (
      <span key={i}>
        {inlineParts.map((ip, j) => {
          if (ip.startsWith('`') && ip.endsWith('`')) {
            return (
              <code key={j} className="bg-gray-950 text-green-400 rounded px-1 py-0.5 text-sm font-mono">
                {ip.slice(1, -1)}
              </code>
            )
          }
          return <span key={j}>{ip}</span>
        })}
      </span>
    )
  })
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user'
  const [showTime, setShowTime] = useState(false)

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4 group`}
      onMouseEnter={() => setShowTime(true)}
      onMouseLeave={() => setShowTime(false)}
    >
      {!isUser && (
        <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white mr-2 mt-1 shrink-0">
          FA
        </div>
      )}
      <div className={`max-w-[70%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? 'bg-blue-600 text-white rounded-tr-sm'
              : 'bg-gray-800 text-gray-100 rounded-tl-sm'
          }`}
        >
          {message.isStreaming && message.content === '' ? (
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </span>
          ) : (
            <div className="whitespace-pre-wrap break-words">
              {renderContent(message.content)}
              {message.isStreaming && (
                <span className="inline-block w-1.5 h-4 bg-gray-400 ml-0.5 animate-pulse align-middle" />
              )}
            </div>
          )}
        </div>
        <span
          className={`text-xs text-gray-500 mt-1 transition-opacity duration-200 ${
            showTime ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {formatTime(new Date(message.timestamp))}
        </span>
      </div>
      {isUser && (
        <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center text-xs font-bold text-white ml-2 mt-1 shrink-0">
          U
        </div>
      )}
    </div>
  )
}

export function ChatPanel() {
  const { messages, addMessage, updateLastMessage, clearMessages, settings, setStatus, agentStatus } = useStore()
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const cancelStreamRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function handleSend() {
    const content = input.trim()
    if (!content || isStreaming) return

    setInput('')

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      timestamp: new Date()
    }
    addMessage(userMessage)

    const assistantMessage: Message = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isStreaming: true
    }
    addMessage(assistantMessage)
    setIsStreaming(true)
    setStatus({ ...agentStatus, status: 'thinking' })

    const cancel = streamChat(
      content,
      settings.userId,
      (chunk) => {
        updateLastMessage(chunk, false)
      },
      () => {
        updateLastMessage('', true)
        setIsStreaming(false)
        setStatus({ ...agentStatus, status: 'idle' })
        cancelStreamRef.current = null
      },
      (_err) => {
        updateLastMessage('\n\n[Error: Failed to get response]', true)
        setIsStreaming(false)
        setStatus({ ...agentStatus, status: 'error' })
        cancelStreamRef.current = null
      }
    )
    cancelStreamRef.current = cancel
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  function handleClear() {
    if (cancelStreamRef.current) {
      cancelStreamRef.current()
      cancelStreamRef.current = null
      setIsStreaming(false)
    }
    clearMessages()
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 shrink-0">
        <div>
          <h2 className="text-lg font-semibold text-gray-100">Chat</h2>
          <p className="text-xs text-gray-500">
            {isStreaming ? 'Agent is typing...' : 'Ask anything'}
          </p>
        </div>
        <button
          onClick={handleClear}
          className="text-xs text-gray-500 hover:text-gray-300 transition-colors px-3 py-1.5 rounded-lg hover:bg-gray-800"
        >
          Clear
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-1">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-blue-600/20 flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <p className="text-gray-400 font-medium">Start a conversation</p>
            <p className="text-gray-600 text-sm mt-1">Type a message below to chat with the agent</p>
          </div>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="px-6 py-4 border-t border-gray-800 shrink-0">
        <div className="flex items-end gap-3 bg-gray-800 rounded-2xl px-4 py-3">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a message... (Enter to send, Shift+Enter for newline)"
            rows={1}
            className="flex-1 bg-transparent text-gray-100 placeholder-gray-500 resize-none outline-none text-sm leading-relaxed max-h-[120px]"
            disabled={isStreaming}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isStreaming}
            className="shrink-0 w-8 h-8 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
          >
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
        <p className="text-xs text-gray-600 mt-2 text-center">
          User ID: {settings.userId.slice(0, 8)}...
        </p>
      </div>
    </div>
  )
}
