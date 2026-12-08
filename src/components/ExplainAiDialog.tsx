import { useEffect, useRef, useState } from 'react'
import type { ReaderSettings } from '../types'
import {
  buildInitialExplainMessages,
  chatWithLocalLlm,
  type ChatMessage,
} from '../lib/llm'

interface ExplainAiDialogProps {
  text: string
  settings: ReaderSettings
  onClose: () => void
  onSaveNote: (conversationText: string, sourceText: string) => void
  onOpenSettings: () => void
}

type VisibleMessage = { role: 'user' | 'assistant'; content: string }

function formatConversationForNote(sourceText: string, visible: VisibleMessage[]): string {
  const lines = visible.map((m) =>
    m.role === 'user' ? `You:\n${m.content}` : `AI:\n${m.content}`,
  )
  return `AI study chat\n\nSource:\n${sourceText}\n\n${lines.join('\n\n')}`
}

export function ExplainAiDialog({
  text,
  settings,
  onClose,
  onSaveNote,
  onOpenSettings,
}: ExplainAiDialogProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [visible, setVisible] = useState<VisibleMessage[]>([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const provider = settings.llmProvider === 'auto' ? 'auto' : settings.llmProvider
  const replyLanguage = settings.llmReplyLanguage || 'auto'

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      const el = listRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
  }

  const runChat = async (nextMessages: ChatMessage[], signal: AbortSignal) => {
    return chatWithLocalLlm({
      baseUrl: settings.llmBaseUrl,
      model: settings.llmModel,
      messages: nextMessages,
      provider,
      signal,
    })
  }

  useEffect(() => {
    if (!settings.llmModel) {
      setLoading(false)
      setError('No local model selected. Open LLM settings and fetch your models first.')
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError('')
    setSaved(false)
    setDraft('')

    const initial = buildInitialExplainMessages(text, replyLanguage)
    setMessages(initial)
    setVisible([])

    void (async () => {
      try {
        const reply = await runChat(initial, controller.signal)
        if (controller.signal.aborted) return
        const withReply: ChatMessage[] = [...initial, { role: 'assistant', content: reply }]
        setMessages(withReply)
        setVisible([{ role: 'assistant', content: reply }])
        scrollToBottom()
      } catch (err) {
        if (controller.signal.aborted) return
        setError(
          err instanceof Error
            ? err.message
            : 'Could not get an explanation from the local LLM',
        )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    text,
    settings.llmBaseUrl,
    settings.llmModel,
    settings.llmProvider,
    settings.llmReplyLanguage,
  ])

  const sendFollowUp = async () => {
    const question = draft.trim()
    if (!question || loading || !settings.llmModel) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: question }]
    setMessages(nextMessages)
    setVisible((prev) => [...prev, { role: 'user', content: question }])
    setDraft('')
    setLoading(true)
    setError('')
    setSaved(false)
    scrollToBottom()

    try {
      const reply = await runChat(nextMessages, controller.signal)
      if (controller.signal.aborted) return
      setMessages([...nextMessages, { role: 'assistant', content: reply }])
      setVisible((prev) => [...prev, { role: 'assistant', content: reply }])
      scrollToBottom()
      inputRef.current?.focus()
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err instanceof Error ? err.message : 'Follow-up failed')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog explain-dialog explain-chat-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
      >
        <header className="dialog-header">
          <h2>Explain using AI</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <p className="dialog-source">{text}</p>
        <p className="llm-model-hint">
          Model: {settings.llmModel || 'not set'} · Reply:{' '}
          {settings.llmReplyLanguage === 'auto'
            ? 'Auto'
            : settings.llmReplyLanguage?.toUpperCase() || 'EN'}{' '}
          · Ask follow-up questions below
        </p>

        <div className="ai-chat-log" ref={listRef}>
          {visible.length === 0 && loading && (
            <p className="llm-status">Asking local LLM for the first explanation…</p>
          )}
          {visible.map((msg, index) => (
            <div
              key={`${msg.role}-${index}`}
              className={`ai-chat-bubble ai-chat-${msg.role}`}
            >
              <span className="ai-chat-role">{msg.role === 'user' ? 'You' : 'AI'}</span>
              <p>{msg.content}</p>
            </div>
          ))}
          {loading && visible.length > 0 && <p className="llm-status">Thinking…</p>}
        </div>

        {error && (
          <>
            <p className="form-error">{error}</p>
            <div className="dialog-actions">
              <button type="button" className="btn ghost" onClick={onOpenSettings}>
                Open LLM settings
              </button>
            </div>
          </>
        )}

        <div className="ai-chat-composer">
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            placeholder="Ask for more clarification…"
            disabled={loading || !settings.llmModel}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendFollowUp()
              }
            }}
          />
          <button
            type="button"
            className="btn primary"
            disabled={loading || !draft.trim() || !settings.llmModel}
            onClick={() => void sendFollowUp()}
          >
            Send
          </button>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!visible.some((m) => m.role === 'assistant') || saved}
            onClick={() => {
              onSaveNote(formatConversationForNote(text, visible), text)
              setSaved(true)
            }}
          >
            {saved ? 'Saved as note' : 'Save chat as note'}
          </button>
        </div>
      </div>
    </div>
  )
}
