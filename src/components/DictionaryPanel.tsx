import { useEffect, useMemo, useRef } from 'react'
import type { DictionaryEntry, LearningCollection } from '../types'

interface DictionaryPanelProps {
  entries: DictionaryEntry[]
  collections: LearningCollection[]
  selectedDictIds: Set<string>
  focusId?: string | null
  onToggleSelect: (id: string) => void
  onCollect: () => void
  onUpdate: (id: string, patch: Partial<Pick<DictionaryEntry, 'word' | 'definition' | 'language'>>) => void
  onDelete: (id: string) => void
  onClose: () => void
  onSpeak: (text: string) => void
  onFocusHandled?: () => void
}

export function DictionaryPanel({
  entries,
  collections,
  selectedDictIds,
  focusId,
  onToggleSelect,
  onCollect,
  onUpdate,
  onDelete,
  onClose,
  onSpeak,
  onFocusHandled,
}: DictionaryPanelProps) {
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())

  const collectedIds = useMemo(() => {
    const ids = new Set<string>()
    collections.forEach((c) => c.dictionaryIds.forEach((id) => ids.add(id)))
    return ids
  }, [collections])

  const looseEntries = entries.filter((e) => !collectedIds.has(e.id))

  useEffect(() => {
    if (!focusId) return
    const el = itemRefs.current.get(focusId)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('is-focused')
    const timer = window.setTimeout(() => {
      el.classList.remove('is-focused')
      onFocusHandled?.()
    }, 2200)
    return () => window.clearTimeout(timer)
  }, [focusId, entries, onFocusHandled])

  return (
    <aside className="side-panel">
      <header className="side-panel-header">
        <h2>Dictionary</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dictionary">
          ×
        </button>
      </header>

      <div className="collect-bar">
        <span>
          {selectedDictIds.size
            ? `${selectedDictIds.size} selected`
            : 'Select words to include in a chapter card'}
        </span>
        <button
          type="button"
          className="btn primary collect-btn"
          disabled={selectedDictIds.size === 0}
          onClick={onCollect}
        >
          Collect chapter
        </button>
      </div>

      {looseEntries.length === 0 ? (
        <p className="empty-state">
          {entries.length
            ? 'All dictionary words are inside chapter learning cards (see Notes).'
            : 'Add words from selected text to build your personal vocabulary list.'}
        </p>
      ) : (
        <ul className="side-list">
          {looseEntries.map((entry) => (
            <li
              key={entry.id}
              className={`side-card ${focusId === entry.id ? 'is-focused' : ''}`}
              style={{ borderLeftColor: entry.color }}
              ref={(node) => {
                if (node) itemRefs.current.set(entry.id, node)
                else itemRefs.current.delete(entry.id)
              }}
            >
              <div className="side-card-meta">
                <label className="select-check">
                  <input
                    type="checkbox"
                    checked={selectedDictIds.has(entry.id)}
                    onChange={() => onToggleSelect(entry.id)}
                  />
                </label>
                <span className="dot" style={{ background: entry.color }} />
                <button type="button" className="text-btn" onClick={() => onSpeak(entry.word)}>
                  Read
                </button>
                <button type="button" className="text-btn danger" onClick={() => onDelete(entry.id)}>
                  Delete
                </button>
              </div>
              <input
                className="dict-word"
                dir="auto"
                lang="ar"
                value={entry.word}
                onChange={(e) => onUpdate(entry.id, { word: e.target.value })}
              />
              <textarea
                dir="auto"
                lang="ar"
                placeholder="Definition / meaning (editable)"
                value={entry.definition}
                onChange={(e) => onUpdate(entry.id, { definition: e.target.value })}
                rows={3}
              />
              <input
                value={entry.language}
                onChange={(e) => onUpdate(entry.id, { language: e.target.value })}
                placeholder="Language"
              />
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
