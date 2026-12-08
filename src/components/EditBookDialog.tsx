import { useRef, useState } from 'react'
import { SHELF_COLORS } from '../types'
import type { DocType } from '../types'
import type { BookListItem, BookRecord } from '../lib/libraryDb'
import { formatBytes } from '../lib/libraryDb'

interface EditBookDialogProps {
  book: BookRecord & { fileSize?: number }
  onClose: () => void
  onSave: (patch: { title: string; shelfColor: string }) => Promise<void>
  onReplaceFile?: (file: File, type: DocType) => Promise<void>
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

export function EditBookDialog({ book, onClose, onSave, onReplaceFile }: EditBookDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(book.title)
  const [shelfColor, setShelfColor] = useState(book.shelfColor)
  const [saving, setSaving] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [error, setError] = useState('')
  const fileSize = (book as BookListItem).fileSize ?? 0
  const missingFile = fileSize <= 0

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed) {
      setError('Title is required.')
      return
    }
    setSaving(true)
    try {
      await onSave({ title: trimmed, shelfColor })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update book')
    } finally {
      setSaving(false)
    }
  }

  const replaceFile = async (file: File | undefined) => {
    if (!file || !onReplaceFile) return
    const type = detectType(file)
    if (!type) {
      setError('Please choose a PDF or Word (.docx) file.')
      return
    }
    setReplacing(true)
    setError('')
    try {
      await onReplaceFile(file, type)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach file')
    } finally {
      setReplacing(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="dialog-header">
          <h2>Edit book</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <label className="field">
          <span>Book title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        <div className="field">
          <div className="field-label-row">
            <span>Shelf color</span>
            <button
              type="button"
              className="text-btn"
              onClick={() => setShelfColor(SHELF_COLORS[0])}
              disabled={shelfColor === SHELF_COLORS[0]}
            >
              Reset color
            </button>
          </div>
          <div className="color-palette shelf-palette">
            {SHELF_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`swatch ${shelfColor === color ? 'active-swatch' : ''}`}
                style={{ background: color }}
                onClick={() => setShelfColor(color)}
              />
            ))}
          </div>
          <div className="shelf-preview" style={{ background: shelfColor }}>
            <span>{title.trim() || 'Book title'}</span>
          </div>
        </div>

        {onReplaceFile && (
          <div className={`field replace-file-field ${missingFile ? 'is-missing' : ''}`}>
            <div className="field-label-row">
              <span>{missingFile ? 'Book file missing' : 'Book file'}</span>
              <strong>{missingFile ? 'Not on disk' : formatBytes(fileSize)}</strong>
            </div>
            <p className="field-hint">
              {missingFile
                ? 'This shelf entry has notes/plan data but no PDF/Word file. Upload the original file to open it again.'
                : `Current file: ${book.fileName}. You can replace it with a new PDF or Word file.`}
            </p>
            <button
              type="button"
              className={`btn ${missingFile ? 'primary' : 'ghost'}`}
              disabled={replacing || saving}
              onClick={() => fileRef.current?.click()}
            >
              {replacing ? 'Uploading…' : missingFile ? 'Upload file' : 'Replace file'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              hidden
              onChange={(e) => {
                const next = e.target.files?.[0]
                e.target.value = ''
                void replaceFile(next)
              }}
            />
          </div>
        )}

        {error && <p className="form-error">{error}</p>}

        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={saving || replacing}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={saving || replacing}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
