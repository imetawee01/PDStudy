import { useState } from 'react'

interface CollectLearningDialogProps {
  defaultTitle: string
  noteCount: number
  dictionaryCount: number
  onClose: () => void
  onConfirm: (title: string) => void
}

export function CollectLearningDialog({
  defaultTitle,
  noteCount,
  dictionaryCount,
  onClose,
  onConfirm,
}: CollectLearningDialogProps) {
  const [title, setTitle] = useState(defaultTitle)

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="dialog-header">
          <h2>Collect chapter learning</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <p className="dialog-source">
          Group {noteCount} note{noteCount === 1 ? '' : 's'} and {dictionaryCount} dictionary
          item{dictionaryCount === 1 ? '' : 's'} into one expandable card, and download a learning
          file.
        </p>

        <label className="field">
          <span>Chapter / collection title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Chapter 3 — What I learned"
          />
        </label>

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!title.trim()}
            onClick={() => onConfirm(title.trim())}
          >
            Collect & download
          </button>
        </div>
      </div>
    </div>
  )
}
