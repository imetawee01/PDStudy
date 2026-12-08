import { useEffect, useMemo, useState } from 'react'
import { TRANSLATE_LANGUAGES } from '../types'
import { detectSourceLang, translateText } from '../lib/translate'

interface TranslateDialogProps {
  text: string
  onClose: () => void
  onSpeak: (text: string, lang?: string) => void
  sourceLang: string
  targetLang: string
  onLangChange: (patch: { translateSource?: string; translateTarget?: string }) => void
}

function toSpeechLang(code: string): string {
  const map: Record<string, string> = {
    ar: 'ar-SA',
    en: 'en-US',
    fr: 'fr-FR',
    es: 'es-ES',
    de: 'de-DE',
    tr: 'tr-TR',
    ur: 'ur-PK',
    hi: 'hi-IN',
    zh: 'zh-CN',
    ja: 'ja-JP',
    pt: 'pt-PT',
    ru: 'ru-RU',
  }
  return map[code] ?? code
}

export function TranslateDialog({
  text,
  onClose,
  onSpeak,
  sourceLang,
  targetLang,
  onLangChange,
}: TranslateDialogProps) {
  const detected = useMemo(
    () => detectSourceLang(text, sourceLang || 'en'),
    [text, sourceLang],
  )
  const [source, setSource] = useState(sourceLang || detected)
  const [target, setTarget] = useState(targetLang || (detected === 'ar' ? 'en' : 'ar'))
  const [result, setResult] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setSource(sourceLang || detected)
  }, [sourceLang, detected])

  useEffect(() => {
    setTarget(targetLang || (detected === 'ar' ? 'en' : 'ar'))
  }, [targetLang, detected])

  const run = async () => {
    setLoading(true)
    setError('')
    try {
      onLangChange({ translateSource: source, translateTarget: target })
      const translated = await translateText(text, target, source)
      setResult(translated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="dialog-header">
          <h2>Translate</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <p className="dialog-source">{text}</p>

        <div className="field-row">
          <label className="field">
            <span>From</span>
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value)
                onLangChange({ translateSource: e.target.value })
              }}
            >
              {TRANSLATE_LANGUAGES.map((lang) => (
                <option key={`from-${lang.code}`} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>To</span>
            <select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                onLangChange({ translateTarget: e.target.value })
              }}
            >
              {TRANSLATE_LANGUAGES.map((lang) => (
                <option key={`to-${lang.code}`} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn primary" onClick={run} disabled={loading}>
            {loading ? 'Translating…' : 'Translate'}
          </button>
        </div>

        {error && <p className="form-error">{error}</p>}

        {result && (
          <div className="dialog-result">
            <p>{result}</p>
            <button
              type="button"
              className="btn ghost"
              onClick={() => onSpeak(result, toSpeechLang(target))}
            >
              Read translation
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
