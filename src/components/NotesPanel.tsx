import { useEffect, useMemo, useRef, useState } from 'react'
import type { DictionaryEntry, LearningCollection, Note } from '../types'
import { isAiChatNote } from '../lib/learningExport'

interface NotesPanelProps {
  notes: Note[]
  dictionary: DictionaryEntry[]
  collections: LearningCollection[]
  selectedNoteIds: Set<string>
  selectedDictIds: Set<string>
  focusId?: string | null
  onToggleNoteSelect: (id: string) => void
  onToggleDictSelect: (id: string) => void
  onClearSelection: () => void
  onCollect: () => void
  onUpdate: (id: string, text: string) => void
  onDelete: (id: string) => void
  onDeleteCollection: (id: string) => void
  onExportCollection: (id: string) => void
  onJumpToNote: (note: Note) => void
  onClose: () => void
  onFocusHandled?: () => void
}

export function NotesPanel({
  notes,
  dictionary,
  collections,
  selectedNoteIds,
  selectedDictIds,
  focusId,
  onToggleNoteSelect,
  onToggleDictSelect,
  onClearSelection,
  onCollect,
  onUpdate,
  onDelete,
  onDeleteCollection,
  onExportCollection,
  onJumpToNote,
  onClose,
  onFocusHandled,
}: NotesPanelProps) {
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const collectedNoteIds = useMemo(() => {
    const ids = new Set<string>()
    collections.forEach((c) => c.noteIds.forEach((id) => ids.add(id)))
    return ids
  }, [collections])

  const collectedDictIds = useMemo(() => {
    const ids = new Set<string>()
    collections.forEach((c) => c.dictionaryIds.forEach((id) => ids.add(id)))
    return ids
  }, [collections])

  const looseNotes = notes.filter((n) => !collectedNoteIds.has(n.id))
  const selectedCount = selectedNoteIds.size + selectedDictIds.size

  useEffect(() => {
    if (!focusId) return
    // Expand collection that contains the focused note
    const owner = collections.find((c) => c.noteIds.includes(focusId))
    if (owner) {
      setExpanded((prev) => new Set(prev).add(owner.id))
    }
    const el = itemRefs.current.get(focusId)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('is-focused')
    const timer = window.setTimeout(() => {
      el.classList.remove('is-focused')
      onFocusHandled?.()
    }, 2200)
    return () => window.clearTimeout(timer)
  }, [focusId, notes, collections, onFocusHandled])

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const renderNoteCard = (note: Note, opts?: { selectable?: boolean; nested?: boolean }) => (
    <li
      key={note.id}
      className={`side-card ${focusId === note.id ? 'is-focused' : ''} ${opts?.nested ? 'nested-card' : ''}`}
      style={{ borderLeftColor: note.color }}
      ref={(node) => {
        if (node) itemRefs.current.set(note.id, node)
        else itemRefs.current.delete(note.id)
      }}
    >
      <div
        className={`side-card-meta ${note.rects?.length || note.markId ? 'is-jumpable' : ''}`}
        title={
          note.rects?.length || note.markId
            ? 'Go to this place in the document'
            : 'No location saved for this note'
        }
        onClick={(e) => {
          const target = e.target as HTMLElement
          if (target.closest('button, label, input')) return
          onJumpToNote(note)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          const target = e.target as HTMLElement
          if (target.closest('button, label, input')) return
          e.preventDefault()
          onJumpToNote(note)
        }}
        role="button"
        tabIndex={0}
      >
        {opts?.selectable !== false && (
          <label className="select-check">
            <input
              type="checkbox"
              checked={selectedNoteIds.has(note.id)}
              onChange={() => onToggleNoteSelect(note.id)}
            />
          </label>
        )}
        <span className="dot" style={{ background: note.color }} />
        <span className="side-card-meta-label">
          {isAiChatNote(note) ? 'AI chat' : 'Note'}
          {(note.rects?.length || note.markId) && (
            <span className="jump-hint"> · go to place</span>
          )}
        </span>
        <button type="button" className="text-btn danger" onClick={() => onDelete(note.id)}>
          Delete
        </button>
      </div>
      <textarea
        dir="auto"
        lang="ar"
        value={note.text}
        onChange={(e) => onUpdate(note.id, e.target.value)}
        rows={opts?.nested ? 3 : 4}
      />
      <time dateTime={new Date(note.updatedAt).toISOString()}>
        {new Date(note.updatedAt).toLocaleString()}
      </time>
    </li>
  )

  return (
    <aside className="side-panel learning-panel">
      <header className="side-panel-header">
        <h2>Notes</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close notes">
          ×
        </button>
      </header>

      <div className="collect-bar">
        <span>
          {selectedCount
            ? `${selectedCount} selected`
            : 'Select notes / dictionary items to collect'}
        </span>
        <div className="collect-bar-actions">
          {selectedCount > 0 && (
            <button type="button" className="text-btn" onClick={onClearSelection}>
              Clear
            </button>
          )}
          <button
            type="button"
            className="btn primary collect-btn"
            disabled={selectedCount === 0}
            onClick={onCollect}
          >
            Collect chapter
          </button>
        </div>
      </div>

      {collections.length > 0 && (
        <section className="collection-section">
          <h3 className="section-label">Chapter learning</h3>
          <ul className="side-list">
            {collections.map((collection) => {
              const open = expanded.has(collection.id)
              const noteItems = collection.noteIds
                .map((id) => notes.find((n) => n.id === id))
                .filter((n): n is Note => Boolean(n))
              const dictItems = collection.dictionaryIds
                .map((id) => dictionary.find((d) => d.id === id))
                .filter((d): d is DictionaryEntry => Boolean(d))

              return (
                <li
                  key={collection.id}
                  className={`side-card collection-card ${open ? 'is-open' : ''}`}
                  style={{ borderLeftColor: collection.color }}
                >
                  <button
                    type="button"
                    className="collection-toggle"
                    onClick={() => toggleExpanded(collection.id)}
                  >
                    <span className="collection-chevron">{open ? '▾' : '▸'}</span>
                    <span className="collection-title">{collection.title}</span>
                    <span className="collection-count">
                      {noteItems.length} notes · {dictItems.length} words
                    </span>
                  </button>
                  <div className="collection-actions">
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => onExportCollection(collection.id)}
                    >
                      Download file
                    </button>
                    <button
                      type="button"
                      className="text-btn danger"
                      onClick={() => onDeleteCollection(collection.id)}
                    >
                      Ungroup
                    </button>
                  </div>
                  {open && (
                    <ul className="collection-body">
                      {noteItems.map((note) => renderNoteCard(note, { selectable: false, nested: true }))}
                      {dictItems.map((entry) => (
                        <li
                          key={entry.id}
                          className="side-card nested-card"
                          style={{ borderLeftColor: entry.color }}
                        >
                          <div className="side-card-meta">
                            <span className="dot" style={{ background: entry.color }} />
                            <span>Dictionary</span>
                          </div>
                          <p className="dict-word-static">{entry.word}</p>
                          <p className="dict-def-static">{entry.definition || '—'}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="loose-section">
        <h3 className="section-label">Loose notes</h3>
        {looseNotes.length === 0 ? (
          <p className="empty-state">
            {collections.length
              ? 'All notes are inside chapter cards. New notes appear here.'
              : 'Select text in a document and choose “Take note”.'}
          </p>
        ) : (
          <ul className="side-list">{looseNotes.map((note) => renderNoteCard(note))}</ul>
        )}
      </section>

      {dictionary.some((d) => !collectedDictIds.has(d.id)) && (
        <section className="loose-section">
          <h3 className="section-label">Dictionary (select to collect)</h3>
          <ul className="side-list">
            {dictionary
              .filter((d) => !collectedDictIds.has(d.id))
              .map((entry) => (
                <li
                  key={entry.id}
                  className="side-card"
                  style={{ borderLeftColor: entry.color }}
                >
                  <div className="side-card-meta">
                    <label className="select-check">
                      <input
                        type="checkbox"
                        checked={selectedDictIds.has(entry.id)}
                        onChange={() => onToggleDictSelect(entry.id)}
                      />
                    </label>
                    <span className="dot" style={{ background: entry.color }} />
                    <span>Word</span>
                  </div>
                  <p className="dict-word-static">{entry.word}</p>
                  <p className="dict-def-static">{entry.definition || '—'}</p>
                </li>
              ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
