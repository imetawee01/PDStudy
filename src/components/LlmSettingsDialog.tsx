import { useEffect, useState } from 'react'
import { TRANSLATE_LANGUAGES, type ReaderSettings } from '../types'
import { fetchLocalModels, type LlmModel } from '../lib/llm'

interface LlmSettingsDialogProps {
  settings: ReaderSettings
  onClose: () => void
  onSettings: (patch: Partial<ReaderSettings>) => void
}

export function LlmSettingsDialog({ settings, onClose, onSettings }: LlmSettingsDialogProps) {
  const [baseUrl, setBaseUrl] = useState(settings.llmBaseUrl)
  const [model, setModel] = useState(settings.llmModel)
  const [provider, setProvider] = useState(settings.llmProvider)
  const [replyLanguage, setReplyLanguage] = useState(settings.llmReplyLanguage || 'en')
  const [models, setModels] = useState<LlmModel[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  const refreshModels = async (url = baseUrl) => {
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const result = await fetchLocalModels(url)
      setModels(result.models)
      setProvider(result.provider)
      setStatus(
        result.models.length
          ? `Found ${result.models.length} model${result.models.length === 1 ? '' : 's'} (${result.provider})`
          : 'Connected, but no models are installed yet.',
      )
      if (result.models.length && !result.models.some((m) => m.name === model)) {
        setModel(result.models[0].name)
      }
    } catch (err) {
      setModels([])
      setError(
        err instanceof Error
          ? `${err.message}. Make sure a local LLM is running (Ollama on :11434 or LM Studio on :1234) and CORS/origins allow this app.`
          : 'Could not fetch local models',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshModels(settings.llmBaseUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = () => {
    onSettings({
      llmBaseUrl: baseUrl.trim() || 'http://127.0.0.1:11434',
      llmModel: model,
      llmProvider: provider,
      llmReplyLanguage: replyLanguage,
    })
    onClose()
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog llm-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="dialog-header">
          <h2>LLM settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <p className="dialog-source">
          Connect to a local model host (Ollama or OpenAI-compatible). Used by “Explain using AI”.
        </p>

        <label className="field">
          <span>Base URL</span>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://127.0.0.1:11434"
          />
        </label>

        <div className="dialog-actions llm-presets">
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setBaseUrl('/ollama')
              void refreshModels('/ollama')
            }}
          >
            Ollama (dev proxy)
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setBaseUrl('/lmstudio')
              void refreshModels('/lmstudio')
            }}
          >
            LM Studio (dev proxy)
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setBaseUrl('http://127.0.0.1:11434')
              void refreshModels('http://127.0.0.1:11434')
            }}
          >
            Direct Ollama
          </button>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={() => void refreshModels()} disabled={loading}>
            {loading ? 'Fetching…' : 'Fetch local models'}
          </button>
        </div>

        {status && <p className="llm-status">{status}</p>}
        {error && <p className="form-error">{error}</p>}

        <label className="field">
          <span>Model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!models.length}>
            {!models.length && <option value="">No models loaded</option>}
            {models.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Reply language</span>
          <select value={replyLanguage} onChange={(e) => setReplyLanguage(e.target.value)}>
            <option value="auto">Auto (same as selected text)</option>
            {TRANSLATE_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={save} disabled={!model}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
