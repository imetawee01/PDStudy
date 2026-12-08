import type { ReaderSettings, SidePanel, VoiceGender } from '../types'
import { DEFAULT_SETTINGS, SPEECH_LANGUAGES } from '../types'

interface ToolbarProps {
  fileName: string
  settings: ReaderSettings
  speaking: boolean
  voiceName: string
  voicesForLang: SpeechSynthesisVoice[]
  panel: SidePanel
  noteCount: number
  dictCount: number
  onSettings: (patch: Partial<ReaderSettings>) => void
  onSpeakDocument: () => void
  onStop: () => void
  onPanel: (panel: SidePanel) => void
  onUploadNew: () => void
  libraryLabel?: boolean
  saveStatus?: string
  shelfColor?: string
  onOpenLlmSettings?: () => void
  onOpenStudyPlan?: () => void
  studyPlanProgressLabel?: string
  pageCount?: number | null
  /** When true, Color applies only to Word docs (PDF keeps original ink) */
  colorForWordOnly?: boolean
}

export function Toolbar({
  fileName,
  settings,
  speaking,
  voiceName,
  voicesForLang,
  panel,
  noteCount,
  dictCount,
  onSettings,
  onSpeakDocument,
  onStop,
  onPanel,
  onUploadNew,
  libraryLabel = false,
  saveStatus = '',
  shelfColor,
  onOpenLlmSettings,
  onOpenStudyPlan,
  studyPlanProgressLabel,
  pageCount,
  colorForWordOnly = false,
}: ToolbarProps) {
  const speedLabel = `${settings.speechRate.toFixed(1)}×`

  return (
    <header className="toolbar">
      <div className="toolbar-brand">
        <span className="brand-mark compact">PDStudy</span>
        {shelfColor && <span className="shelf-dot" style={{ background: shelfColor }} title="Shelf color" />}
        <span className="file-name" title={fileName}>
          {fileName}
        </span>
        {pageCount && pageCount > 0 ? (
          <span className="page-count-badge" title="Page count">
            {pageCount} pages
          </span>
        ) : null}
        {saveStatus && <span className="save-status">{saveStatus}</span>}
      </div>

      <div className="toolbar-group">
        <label className="tool-field">
          <span>Size</span>
          <input
            type="range"
            min={12}
            max={36}
            value={settings.fontSize}
            onChange={(e) => onSettings({ fontSize: Number(e.target.value) })}
          />
          <em>{settings.fontSize}px</em>
        </label>

        <label
          className="tool-field"
          title={
            colorForWordOnly
              ? 'Text color applies to Word files. PDFs keep their original colors so Arabic and complex books render correctly.'
              : 'Text color'
          }
        >
          <span>Color</span>
          <input
            type="color"
            value={settings.fontColor}
            disabled={colorForWordOnly}
            onChange={(e) => onSettings({ fontColor: e.target.value })}
          />
          <button
            type="button"
            className="text-btn tool-reset-color"
            title="Reset text color to default"
            disabled={settings.fontColor.toLowerCase() === DEFAULT_SETTINGS.fontColor.toLowerCase()}
            onClick={() => onSettings({ fontColor: DEFAULT_SETTINGS.fontColor })}
          >
            Reset
          </button>
        </label>
      </div>

      <div className="toolbar-group">
        <label className="tool-field">
          <span>Language</span>
          <select
            value={settings.speechLang}
            onChange={(e) => onSettings({ speechLang: e.target.value, voiceURI: '' })}
          >
            {SPEECH_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <label className="tool-field">
          <span>Voice</span>
          <select
            value={settings.voiceGender}
            onChange={(e) =>
              onSettings({ voiceGender: e.target.value as VoiceGender, voiceURI: '' })
            }
          >
            <option value="female">Woman</option>
            <option value="male">Man</option>
          </select>
        </label>

        <label className="tool-field voice-select">
          <span>Speaker</span>
          <select
            value={settings.voiceURI}
            onChange={(e) => onSettings({ voiceURI: e.target.value })}
            title={voiceName}
          >
            <option value="">Auto (best quality)</option>
            {voicesForLang.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name}
              </option>
            ))}
          </select>
        </label>

        <label className="tool-field">
          <span>Read speed</span>
          <input
            type="range"
            min={0.5}
            max={1.8}
            step={0.05}
            value={settings.speechRate}
            onChange={(e) => onSettings({ speechRate: Number(e.target.value) })}
            aria-valuetext={speedLabel}
          />
          <em>{speedLabel}</em>
        </label>

        {speaking ? (
          <button type="button" className="btn danger" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={onSpeakDocument}>
            Read aloud
          </button>
        )}
      </div>

      <div className="toolbar-group end">
        {onOpenLlmSettings && (
          <button type="button" className="btn ghost" onClick={onOpenLlmSettings} title={settings.llmModel || 'Configure local LLM'}>
            AI{settings.llmModel ? ` · ${settings.llmModel.split(':')[0]}` : ''}
          </button>
        )}
        {onOpenStudyPlan && (
          <button
            type="button"
            className="btn ghost"
            onClick={onOpenStudyPlan}
            title="Study plan organizer"
          >
            Plan{studyPlanProgressLabel ? ` · ${studyPlanProgressLabel}` : ''}
          </button>
        )}
        <button
          type="button"
          className={`btn ghost ${panel === 'notes' ? 'active' : ''}`}
          onClick={() => onPanel(panel === 'notes' ? 'none' : 'notes')}
        >
          Notes ({noteCount})
        </button>
        <button
          type="button"
          className={`btn ghost ${panel === 'dictionary' ? 'active' : ''}`}
          onClick={() => onPanel(panel === 'dictionary' ? 'none' : 'dictionary')}
        >
          Dictionary ({dictCount})
        </button>
        <button type="button" className="btn ghost" onClick={onUploadNew}>
          {libraryLabel ? 'Library' : 'New file'}
        </button>
      </div>
    </header>
  )
}
