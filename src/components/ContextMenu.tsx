import { HIGHLIGHT_COLORS } from '../types'

export interface SelectionPayload {
  text: string
  x: number
  y: number
}

interface ContextMenuProps {
  payload: SelectionPayload
  onCopy: () => void
  onRead: () => void
  onTranslate: () => void
  onSearch: () => void
  onRepeat: () => void
  onHighlight: (color: string) => void
  onNote: (color: string) => void
  onDictionary: () => void
  onExplainAi: () => void
  onClose: () => void
}

export function ContextMenu({
  payload,
  onCopy,
  onRead,
  onTranslate,
  onSearch,
  onRepeat,
  onHighlight,
  onNote,
  onDictionary,
  onExplainAi,
  onClose,
}: ContextMenuProps) {
  const menuWidth = 280
  const menuMaxHeight =
    typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.7, window.innerHeight - 24) : 420
  const maxX = typeof window !== 'undefined' ? window.innerWidth - menuWidth : payload.x
  const maxY = typeof window !== 'undefined' ? window.innerHeight - menuMaxHeight - 12 : payload.y
  const left = Math.max(8, Math.min(payload.x, maxX))
  const top = Math.max(8, Math.min(payload.y, maxY))

  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div
        className="context-menu"
        style={{ left, top }}
        role="menu"
        onMouseDown={(e) => e.preventDefault()}
      >
        <p className="context-preview">{payload.text.slice(0, 80)}{payload.text.length > 80 ? '…' : ''}</p>

        <button type="button" role="menuitem" onClick={onCopy}>
          Copy
        </button>
        <button type="button" role="menuitem" onClick={onRead}>
          Read selected text
        </button>
        <button type="button" role="menuitem" onClick={onTranslate}>
          Translate…
        </button>
        <button type="button" role="menuitem" onClick={onExplainAi}>
          Explain using AI
        </button>
        <button type="button" role="menuitem" onClick={onSearch}>
          Search the Internet
        </button>
        <button type="button" role="menuitem" onClick={onRepeat}>
          Repeat reading
        </button>

        <div className="context-section">
          <span>Highlight</span>
          <div className="color-palette">
            {HIGHLIGHT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className="swatch"
                style={{ background: color }}
                aria-label={`Highlight ${color}`}
                onClick={() => onHighlight(color)}
              />
            ))}
          </div>
        </div>

        <div className="context-section">
          <span>Take note</span>
          <div className="color-palette">
            {HIGHLIGHT_COLORS.map((color) => (
              <button
                key={`note-${color}`}
                type="button"
                className="swatch"
                style={{ background: color }}
                aria-label={`Note color ${color}`}
                onClick={() => onNote(color)}
              />
            ))}
          </div>
        </div>

        <button type="button" role="menuitem" onClick={onDictionary}>
          Add word to dictionary
        </button>
      </div>
    </>
  )
}
