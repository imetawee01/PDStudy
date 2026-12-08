import { useRef, useState } from 'react'
import { SHELF_COLORS } from '../types'
import type { DocType } from '../types'

interface AddBookDialogProps {
  onClose: () => void
  onSave: (payload: {
    title: string
    shelfColor: string
    file: File
    type: DocType
  }) => Promise<void>
}

function detectType(file: File): DocType | null {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf'
  if (
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    file.type.includes('wordprocessingml') ||
    file.type === 'application/msword'
  ) {
    return 'word'
  }
  return null
}

export function AddBookDialog({ onClose, onSave }: AddBookDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [shelfColor, setShelfColor] = useState<string>(SHELF_COLORS[0])
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const pickFile = (next: File | undefined) => {
    if (!next) return
    const type = detectType(next)
    if (!type) {
      setError('Please choose a PDF or Word (.docx) file.')
      setFile(null)
      return
    }
    setError('')
    setFile(next)
    if (!title.trim()) {
      setTitle(next.name.replace(/\.(pdf|docx?)$/i, ''))
    }
  }

  const submit = async () => {
    if (!file) {
      setError('Choose a file to add.')
      return
    }
    const type = detectType(file)
    if (!type) {
      setError('Please choose a PDF or Word (.docx) file.')
      return
    }
    const trimmed = title.trim() || file.name.replace(/\.(pdf|docx?)$/i, '')
    setSaving(true)
    setError('')
    try {
      await onSave({ title: trimmed, shelfColor, file, type })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save book')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog add-book-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="dialog-header">
          <h2>Add book to library</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <label className="field">
          <span>Book title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Machine Learning Basics"
          />
        </label>

        <div className="field">
          <span>Shelf color</span>
          <div className="color-palette shelf-palette">
            {SHELF_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`swatch ${shelfColor === color ? 'active-swatch' : ''}`}
                style={{ background: color }}
                aria-label={`Shelf ${color}`}
                onClick={() => setShelfColor(color)}
              />
            ))}
          </div>
          <div className="shelf-preview" style={{ background: shelfColor }}>
            <span>{title.trim() || 'Book title'}</span>
          </div>
        </div>

        <div
          className="upload-drop compact"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            pickFile(e.dataTransfer.files[0])
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click()
          }}
        >
          <p className="upload-title">{file ? file.name : 'Choose PDF or Word file'}</p>
          <p className="upload-hint">Click or drop a file</p>
          <input
            ref={inputRef}
            type="file"
            hidden
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => pickFile(e.target.files?.[0])}
          />
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : 'Add to library'}
          </button>
        </div>
      </div>
    </div>
  )
}
