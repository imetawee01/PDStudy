import { useRef } from 'react'
import type { BookListItem, StorageEstimateInfo } from '../lib/libraryDb'
import { formatBytes } from '../lib/libraryDb'
import { multiBookPlanProgress } from '../lib/multiBookStudyPlan'
import { studyPlanProgress } from '../lib/studyPlan'
import type { MultiBookStudyPlan } from '../types'

interface LibraryProps {
  books: BookListItem[]
  loading: boolean
  storageInfo: StorageEstimateInfo | null
  backupBusy: boolean
  libraryStudyPlan: MultiBookStudyPlan | null
  countingBookId?: string | null
  onAdd: () => void
  onOpen: (book: BookListItem) => void
  onDelete: (book: BookListItem) => void
  onEdit: (book: BookListItem) => void
  onPlan: (book: BookListItem) => void
  onCountPages: (book: BookListItem) => void
  onOpenMultiPlan: () => void
  onExportBackup: () => void
  /** Desktop may open a native file dialog when no File is passed. */
  onImportBackup: (file?: File) => void
}

export function Library({
  books,
  loading,
  storageInfo,
  backupBusy,
  libraryStudyPlan,
  countingBookId = null,
  onAdd,
  onOpen,
  onDelete,
  onEdit,
  onPlan,
  onCountPages,
  onOpenMultiPlan,
  onExportBackup,
  onImportBackup,
}: LibraryProps) {
  const importRef = useRef<HTMLInputElement>(null)
  const totalFileBytes = books.reduce((sum, b) => sum + (b.fileSize || 0), 0)
  const multiProgress = multiBookPlanProgress(libraryStudyPlan)

  return (
    <div className="library-screen">
      <header className="library-hero">
        <p className="brand-mark">PDStudy</p>
        <h1>Your library</h1>
        <p className="library-sub">
          Save books with highlights, notes, and dictionary words. Plan one book or several for a
          week or month.
        </p>
        <div className="library-hero-actions">
          <button type="button" className="btn primary" onClick={onAdd}>
            Add book
          </button>
          <button type="button" className="btn ghost" onClick={onOpenMultiPlan} disabled={books.length === 0}>
            Multi-book plan
            {libraryStudyPlan
              ? ` · ${multiProgress.done}/${multiProgress.total}`
              : ''}
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={backupBusy || books.length === 0}
            onClick={onExportBackup}
          >
            Export backup
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={backupBusy}
            onClick={() => {
              if (window.pdstudy?.dialog) {
                void onImportBackup()
                return
              }
              importRef.current?.click()
            }}
          >
            Import backup
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) onImportBackup(file)
            }}
          />
        </div>

        <div className="library-storage" aria-live="polite">
          <div className="library-storage-row">
            <span>Library files</span>
            <strong>{formatBytes(totalFileBytes)}</strong>
          </div>
          {storageInfo?.dataPath && (
            <div className="library-storage-row library-storage-path" title={storageInfo.dataPath}>
              <span>Data folder</span>
              <strong>{storageInfo.dataPath}</strong>
            </div>
          )}
          {storageInfo && storageInfo.quota > 0 && (
            <>
              <div className="library-storage-row">
                <span>Browser storage</span>
                <strong>
                  {formatBytes(storageInfo.usage)} / {formatBytes(storageInfo.quota)}
                </strong>
              </div>
              <div
                className={`library-storage-bar ${storageInfo.usageRatio > 0.85 ? 'is-warning' : ''}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(storageInfo.usageRatio * 100)}
              >
                <span style={{ width: `${Math.min(100, storageInfo.usageRatio * 100)}%` }} />
              </div>
            </>
          )}
        </div>
      </header>

      {loading ? (
        <p className="library-status">Loading library…</p>
      ) : books.length === 0 ? (
        <div className="library-empty">
          <p>No books yet. Add a PDF or Word file to start your shelf.</p>
          <button type="button" className="btn ghost" onClick={onAdd}>
            Add your first book
          </button>
        </div>
      ) : (
        <ul className="library-grid">
          {books.map((book) => {
            const planProgress = studyPlanProgress(book.studyPlan)
            const missingFile = !book.fileSize || book.fileSize <= 0
            return (
              <li key={book.id} className={`book-card ${missingFile ? 'book-card-missing' : ''}`}>
                <button
                  type="button"
                  className="book-spine"
                  style={{ background: book.shelfColor }}
                  onClick={() => (missingFile ? onEdit(book) : onOpen(book))}
                >
                  <span className="book-spine-title">{book.title}</span>
                  <span className="book-spine-meta">
                    {book.type.toUpperCase()} ·{' '}
                    {book.pageCount && book.pageCount > 0
                      ? `${book.pageCount} pages`
                      : 'pages ?'}{' '}
                    · {missingFile ? 'file missing' : formatBytes(book.fileSize)} ·{' '}
                    {book.notes.length} notes
                  </span>
                  {missingFile && (
                    <span className="book-missing-chip">File missing — upload again</span>
                  )}
                  {book.studyPlan && (
                    <span className="book-plan-chip">
                      Book plan {planProgress.done}/{planProgress.total} ·{' '}
                      {Math.round(planProgress.ratio * 100)}%
                      <span className="book-plan-chip-bar">
                        <span style={{ width: `${planProgress.ratio * 100}%` }} />
                      </span>
                    </span>
                  )}
                </button>
                <div className="book-card-actions">
                  {missingFile ? (
                    <button type="button" className="text-btn accent" onClick={() => onEdit(book)}>
                      Upload file
                    </button>
                  ) : (
                    <button type="button" className="text-btn" onClick={() => onOpen(book)}>
                      Open
                    </button>
                  )}
                  <button type="button" className="text-btn" onClick={() => onPlan(book)}>
                    Plan
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    disabled={countingBookId === book.id || missingFile}
                    onClick={() => onCountPages(book)}
                  >
                    {countingBookId === book.id
                      ? 'Counting…'
                      : book.pageCount
                        ? 'Recount'
                        : 'Count pages'}
                  </button>
                  <button type="button" className="text-btn" onClick={() => onEdit(book)}>
                    Edit
                  </button>
                  <button type="button" className="text-btn danger" onClick={() => onDelete(book)}>
                    Delete
                  </button>
                </div>
                <time dateTime={new Date(book.updatedAt).toISOString()}>
                  Updated {new Date(book.updatedAt).toLocaleString()}
                </time>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
