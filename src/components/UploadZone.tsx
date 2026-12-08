import { useRef, useState } from 'react'
import type { DocType } from '../types'

interface UploadZoneProps {
  onFile: (file: File, type: DocType) => void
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

export function UploadZone({ onFile }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')

  const handleFile = (file: File | undefined) => {
    if (!file) return
    const type = detectType(file)
    if (!type) {
      setError('Please upload a PDF or Word (.docx) file.')
      return
    }
    setError('')
    onFile(file, type)
  }

  return (
    <div className="upload-screen">
      <div className="upload-brand">
        <p className="brand-mark">PDStudy</p>
        <h1>Read. Highlight. Learn.</h1>
        <p className="upload-sub">
          Open a PDF or Word document, listen in Arabic or English, and keep notes and vocabulary in one place.
        </p>
      </div>

      <div
        className={`upload-drop ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          handleFile(e.dataTransfer.files[0])
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click()
        }}
      >
        <div className="upload-icon" aria-hidden>
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
            <path
              d="M24 8v22M24 8l-7 7M24 8l7 7M10 32v6a2 2 0 002 2h24a2 2 0 002-2v-6"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <p className="upload-title">Upload PDF or Word</p>
        <p className="upload-hint">Drag and drop, or click to browse</p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          hidden
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>

      {error && <p className="upload-error">{error}</p>}
    </div>
  )
}
