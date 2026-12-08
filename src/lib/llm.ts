import { TRANSLATE_LANGUAGES } from '../types'

export interface LlmModel {
  name: string
  size?: number
  modifiedAt?: string
}

export interface LlmProviderInfo {
  provider: 'ollama' | 'openai-compatible'
  models: LlmModel[]
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '')
}

function languageLabel(code: string): string {
  if (!code || code === 'auto') return 'the same language as the selected text'
  const match = TRANSLATE_LANGUAGES.find((l) => l.code === code)
  return match?.label ?? code
}

export function buildStudySystemPrompt(replyLanguage: string): string {
  const lang = languageLabel(replyLanguage)
  return `You are a clear study assistant helping a learner understand a book passage. Explain simply and helpfully. Keep answers concise unless the user asks for more detail. Always write your entire reply in ${lang}. Do not switch languages. If the user asks for clarification, stay focused on the passage and prior context.`
}

export function buildInitialExplainMessages(
  selectedText: string,
  replyLanguage: string,
): ChatMessage[] {
  const lang = languageLabel(replyLanguage)
  return [
    { role: 'system', content: buildStudySystemPrompt(replyLanguage) },
    {
      role: 'user',
      content: `Please explain this text in ${lang}:\n\n"""${selectedText}"""`,
    },
  ]
}

/** List local models from Ollama (`/api/tags`). */
export async function fetchOllamaModels(baseUrl: string): Promise<LlmModel[]> {
  const base = normalizeBaseUrl(baseUrl)
  const res = await fetch(`${base}/api/tags`)
  if (!res.ok) throw new Error(`Could not reach Ollama (${res.status})`)
  const data = (await res.json()) as {
    models?: Array<{ name: string; size?: number; modified_at?: string }>
  }
  return (data.models ?? []).map((m) => ({
    name: m.name,
    size: m.size,
    modifiedAt: m.modified_at,
  }))
}

/** List models from OpenAI-compatible local servers (LM Studio, etc.). */
export async function fetchOpenAiCompatibleModels(baseUrl: string): Promise<LlmModel[]> {
  const base = normalizeBaseUrl(baseUrl)
  const res = await fetch(`${base}/v1/models`)
  if (!res.ok) throw new Error(`Could not list models (${res.status})`)
  const data = (await res.json()) as { data?: Array<{ id: string }> }
  return (data.data ?? []).map((m) => ({ name: m.id }))
}

export async function fetchLocalModels(baseUrl: string): Promise<LlmProviderInfo> {
  const base = normalizeBaseUrl(baseUrl)
  try {
    const models = await fetchOllamaModels(base)
    return { provider: 'ollama', models }
  } catch {
    const models = await fetchOpenAiCompatibleModels(base)
    return { provider: 'openai-compatible', models }
  }
}

async function chatWithOllama(
  baseUrl: string,
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<string> {
  const base = normalizeBaseUrl(baseUrl)
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
      stream: false,
      messages,
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(detail || `LLM request failed (${res.status})`)
  }

  const data = (await res.json()) as { message?: { content?: string }; response?: string }
  const text = data.message?.content ?? data.response ?? ''
  if (!text.trim()) throw new Error('Empty response from the local model')
  return text.trim()
}

async function chatWithOpenAiCompatible(
  baseUrl: string,
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<string> {
  const base = normalizeBaseUrl(baseUrl)
  const res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages,
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(detail || `LLM request failed (${res.status})`)
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const text = data.choices?.[0]?.message?.content ?? ''
  if (!text.trim()) throw new Error('Empty response from the local model')
  return text.trim()
}

export async function chatWithLocalLlm(options: {
  baseUrl: string
  model: string
  messages: ChatMessage[]
  provider?: 'ollama' | 'openai-compatible' | 'auto'
  signal?: AbortSignal
}): Promise<string> {
  const provider = options.provider ?? 'auto'
  if (provider === 'openai-compatible') {
    return chatWithOpenAiCompatible(
      options.baseUrl,
      options.model,
      options.messages,
      options.signal,
    )
  }
  if (provider === 'ollama') {
    return chatWithOllama(options.baseUrl, options.model, options.messages, options.signal)
  }

  try {
    return await chatWithOllama(
      options.baseUrl,
      options.model,
      options.messages,
      options.signal,
    )
  } catch {
    return chatWithOpenAiCompatible(
      options.baseUrl,
      options.model,
      options.messages,
      options.signal,
    )
  }
}

/** One-shot explain (kept for compatibility). */
export async function explainSelectedText(options: {
  baseUrl: string
  model: string
  text: string
  replyLanguage?: string
  provider?: 'ollama' | 'openai-compatible' | 'auto'
  signal?: AbortSignal
}): Promise<string> {
  const messages = buildInitialExplainMessages(options.text, options.replyLanguage || 'auto')
  return chatWithLocalLlm({
    baseUrl: options.baseUrl,
    model: options.model,
    messages,
    provider: options.provider,
    signal: options.signal,
  })
}
