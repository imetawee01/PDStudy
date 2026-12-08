import { useEffect, useMemo, useState } from 'react'
import type { BookListItem } from '../lib/libraryDb'
import type { MilestoneStatus, MultiBookStudyPlan, ReaderSettings } from '../types'
import {
  buildLlmMultiBookPlan,
  buildSimpleMultiBookPlan,
  groupMilestonesByDay,
  multiBookPlanProgress,
  normalizeBookRange,
  setDayStatus,
  setMultiMilestoneStatus,
} from '../lib/multiBookStudyPlan'

type PlanView = 'bars' | 'kanban'

interface PageWindow {
  from: string
  to: string
}

interface MultiBookStudyPlanOrganizerProps {
  books: BookListItem[]
  plan: MultiBookStudyPlan | null
  settings: ReaderSettings
  onClose: () => void
  onSave: (plan: MultiBookStudyPlan | null) => Promise<void> | void
  onCountPages: (book: BookListItem) => Promise<void>
  onOpenLlmSettings?: () => void
}

const KANBAN_COLUMNS: { status: MilestoneStatus; label: string }[] = [
  { status: 'todo', label: 'To do' },
  { status: 'doing', label: 'In progress' },
  { status: 'done', label: 'Done' },
]

function initialWindows(
  books: BookListItem[],
  plan: MultiBookStudyPlan | null,
): Record<string, PageWindow> {
  const map: Record<string, PageWindow> = {}
  for (const book of books) {
    const saved = plan?.bookRanges?.find((r) => r.bookId === book.id)
    const max = book.pageCount && book.pageCount > 0 ? book.pageCount : 1
    map[book.id] = {
      from: String(saved?.pageFrom ?? 1),
      to: String(saved?.pageTo ?? max),
    }
  }
  return map
}

export function MultiBookStudyPlanOrganizer({
  books,
  plan,
  settings,
  onClose,
  onSave,
  onCountPages,
  onOpenLlmSettings,
}: MultiBookStudyPlanOrganizerProps) {
  const [view, setView] = useState<PlanView>('bars')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(plan?.bookIds ?? []),
  )
  const [pageWindows, setPageWindows] = useState<Record<string, PageWindow>>(() =>
    initialWindows(books, plan),
  )
  const [totalDays, setTotalDays] = useState(plan?.totalDays || 7)
  const [focus, setFocus] = useState('')
  const [busy, setBusy] = useState(false)
  const [countingId, setCountingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<MultiBookStudyPlan | null>(plan)

  // Keep windows in sync when page counts become available
  useEffect(() => {
    setPageWindows((prev) => {
      const next = { ...prev }
      for (const book of books) {
        const max = book.pageCount && book.pageCount > 0 ? book.pageCount : 1
        const cur = next[book.id]
        if (!cur) {
          next[book.id] = { from: '1', to: String(max) }
          continue
        }
        const toNum = Number(cur.to)
        if (!Number.isFinite(toNum) || toNum > max || toNum < 1) {
          next[book.id] = { ...cur, to: String(max) }
        }
      }
      return next
    })
  }, [books])

  const progress = useMemo(() => multiBookPlanProgress(draft), [draft])
  const dayGroups = useMemo(
    () => (draft ? groupMilestonesByDay(draft.milestones) : []),
    [draft],
  )
  const selectedBooks = books.filter((b) => selectedIds.has(b.id))
  const missingPages = selectedBooks.filter((b) => !b.pageCount || b.pageCount <= 0)

  const plannedPageTotal = selectedBooks.reduce((sum, b) => {
    if (!b.pageCount) return sum
    const win = pageWindows[b.id]
    const range = normalizeBookRange({
      pageCount: b.pageCount,
      pageFrom: Number(win?.from),
      pageTo: Number(win?.to),
    })
    return sum + range.span
  }, 0)

  const toggleBook = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const setWindow = (bookId: string, patch: Partial<PageWindow>) => {
    setPageWindows((prev) => {
      const current = prev[bookId] ?? { from: '1', to: '1' }
      return {
        ...prev,
        [bookId]: { ...current, ...patch },
      }
    })
  }

  const persist = async (next: MultiBookStudyPlan | null) => {
    setDraft(next)
    if (next) setSelectedIds(new Set(next.bookIds))
    await onSave(next)
  }

  const planInputs = () =>
    selectedBooks
      .filter((b) => (b.pageCount || 0) > 0)
      .map((b) => {
        const win = pageWindows[b.id]
        const range = normalizeBookRange({
          pageCount: b.pageCount as number,
          pageFrom: Number(win?.from),
          pageTo: Number(win?.to),
        })
        return {
          id: b.id,
          title: b.title,
          shelfColor: b.shelfColor,
          pageCount: b.pageCount as number,
          pageFrom: range.pageFrom,
          pageTo: range.pageTo,
        }
      })

  const createSimple = async () => {
    setError('')
    if (!selectedIds.size) {
      setError('Select at least one book')
      return
    }
    if (missingPages.length) {
      setError(`Count pages for: ${missingPages.map((b) => b.title).join(', ')}`)
      return
    }
    setBusy(true)
    try {
      const next = buildSimpleMultiBookPlan({
        books: planInputs(),
        totalDays,
      })
      await persist(next)
      setView('bars')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create plan')
    } finally {
      setBusy(false)
    }
  }

  const createWithAi = async () => {
    setError('')
    if (!selectedIds.size) {
      setError('Select at least one book')
      return
    }
    if (missingPages.length) {
      setError(`Count pages for: ${missingPages.map((b) => b.title).join(', ')}`)
      return
    }
    setBusy(true)
    try {
      const next = await buildLlmMultiBookPlan({
        books: planInputs(),
        totalDays,
        focus,
        settings,
      })
      await persist(next)
      setView('bars')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI planning failed')
    } finally {
      setBusy(false)
    }
  }

  const updateStatus = async (milestoneId: string, status: MilestoneStatus) => {
    if (!draft) return
    await persist(setMultiMilestoneStatus(draft, milestoneId, status))
  }

  const updateDay = async (day: number, status: MilestoneStatus) => {
    if (!draft) return
    await persist(setDayStatus(draft, day, status))
  }

  const clearPlan = async () => {
    if (!window.confirm('Delete this multi-book study plan?')) return
    await persist(null)
  }

  const countPages = async (book: BookListItem) => {
    setCountingId(book.id)
    setError('')
    try {
      await onCountPages(book)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not count pages')
    } finally {
      setCountingId(null)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog study-plan-dialog multi-plan-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
      >
        <header className="dialog-header">
          <div>
            <h2>Multi-book study plan</h2>
            <p className="study-plan-book">Week / month plan across selected books</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="multi-plan-layout">
          <section className="multi-plan-select">
            <h3>Select books</h3>
            <p className="study-plan-lead">
              Choose books, set From–To pages for each (you can plan only part of a full upload), then
              build or rebuild.
            </p>
            <ul className="multi-plan-book-list">
              {books.map((book) => {
                const selected = selectedIds.has(book.id)
                const win = pageWindows[book.id] ?? { from: '1', to: String(book.pageCount || 1) }
                const max = book.pageCount && book.pageCount > 0 ? book.pageCount : undefined
                return (
                  <li key={book.id} className={`multi-plan-book ${selected ? 'is-selected' : ''}`}>
                    <div className="multi-plan-book-main">
                      <label>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleBook(book.id)}
                        />
                        <span className="multi-plan-book-swatch" style={{ background: book.shelfColor }} />
                        <span className="multi-plan-book-meta">
                          <strong>{book.title}</strong>
                          <em>
                            {book.pageCount && book.pageCount > 0
                              ? `${book.pageCount} pages total`
                              : 'Pages unknown'}
                          </em>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="text-btn"
                        disabled={countingId === book.id}
                        onClick={() => void countPages(book)}
                      >
                        {countingId === book.id
                          ? 'Counting…'
                          : book.pageCount
                            ? 'Recount'
                            : 'Count pages'}
                      </button>
                    </div>
                    {selected && (
                      <div className="multi-plan-range">
                        <label>
                          From
                          <input
                            type="number"
                            min={1}
                            max={max}
                            value={win.from}
                            onChange={(e) => setWindow(book.id, { from: e.target.value })}
                          />
                        </label>
                        <label>
                          To
                          <input
                            type="number"
                            min={1}
                            max={max}
                            value={win.to}
                            onChange={(e) => setWindow(book.id, { to: e.target.value })}
                          />
                        </label>
                        <button
                          type="button"
                          className="text-btn"
                          disabled={!max}
                          onClick={() =>
                            setWindow(book.id, { from: '1', to: String(max || 1) })
                          }
                        >
                          Whole book
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>

            <div className="multi-plan-presets">
              <button type="button" className={`chip-btn ${totalDays === 7 ? 'active' : ''}`} onClick={() => setTotalDays(7)}>
                1 week
              </button>
              <button type="button" className={`chip-btn ${totalDays === 30 ? 'active' : ''}`} onClick={() => setTotalDays(30)}>
                1 month
              </button>
              <label className="multi-plan-days">
                Days
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={totalDays}
                  onChange={(e) => setTotalDays(Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            </div>

            <p className="field-hint">
              {selectedBooks.length} selected · {plannedPageTotal} planned pages
              {plannedPageTotal > 0
                ? ` · ~${(plannedPageTotal / Math.max(1, totalDays)).toFixed(1)} pages/day`
                : ''}
            </p>

            <label className="form-field">
              <span>Focus for AI (optional)</span>
              <input
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="e.g. finish before exams"
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <div className="study-plan-create-actions">
              <button type="button" className="btn primary" disabled={busy} onClick={() => void createSimple()}>
                {draft ? 'Replan simple' : 'Create simple plan'}
              </button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => void createWithAi()}>
                {draft ? 'Replan with AI' : 'Plan with local AI'}
              </button>
              {onOpenLlmSettings && (
                <button type="button" className="text-btn" onClick={onOpenLlmSettings}>
                  AI settings
                </button>
              )}
            </div>
          </section>

          <section className="multi-plan-view">
            {!draft ? (
              <div className="library-empty">
                <p>Select books, set week/month length, then create a plan. Unselect a book anytime and replan.</p>
              </div>
            ) : (
              <>
                <div className="study-plan-summary">
                  <div className="study-plan-summary-top">
                    <div>
                      <strong>{draft.title}</strong>
                      <p>{draft.summary}</p>
                    </div>
                    <span className="study-plan-source">
                      {draft.source === 'llm' ? 'AI plan' : 'Simple plan'}
                    </span>
                  </div>
                  <div className="study-plan-progress-meta">
                    <strong>
                      {progress.done}/{progress.total} milestones
                    </strong>
                    <span>{Math.round(progress.ratio * 100)}% complete</span>
                  </div>
                  <div className="study-plan-overall-bar">
                    <span style={{ width: `${progress.ratio * 100}%` }} />
                  </div>
                  <p className="study-plan-how">
                    Each day mixes pages from every selected book. Mark each book chunk Reached, or mark the whole day done.
                  </p>
                </div>

                <div className="study-plan-toolbar">
                  <div className="study-plan-view-toggle">
                    <button type="button" className={view === 'bars' ? 'active' : ''} onClick={() => setView('bars')}>
                      By day
                    </button>
                    <button type="button" className={view === 'kanban' ? 'active' : ''} onClick={() => setView('kanban')}>
                      Kanban
                    </button>
                  </div>
                  <button type="button" className="text-btn danger" onClick={() => void clearPlan()}>
                    Delete plan
                  </button>
                </div>

                {view === 'bars' ? (
                  <ul className="study-plan-bars multi-day-list">
                    {dayGroups.map((group) => (
                      <li key={group.day} className={`multi-day-card status-${group.status}`}>
                        <div className="multi-day-head">
                          <div>
                            <strong>Day {group.day}</strong>
                            <span>
                              {group.doneCount}/{group.items.length} books reached
                            </span>
                          </div>
                          <div className="multi-day-actions">
                            <button type="button" className="text-btn" onClick={() => void updateDay(group.day, 'doing')}>
                              In progress
                            </button>
                            <button type="button" className="text-btn" onClick={() => void updateDay(group.day, 'done')}>
                              Day done
                            </button>
                          </div>
                        </div>
                        <div className="study-milestone-bar multi-day-bar">
                          <span
                            style={{
                              width: `${group.items.length ? (group.doneCount / group.items.length) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <ul className="multi-day-books">
                          {group.items.map((m) => (
                            <li key={m.id} className={`multi-day-book status-${m.status}`}>
                              <span
                                className="multi-plan-book-swatch"
                                style={{ background: m.shelfColor || '#2e7d62' }}
                              />
                              <div className="multi-day-book-meta">
                                <strong>{m.bookTitle}</strong>
                                <em>{m.targetLabel || m.title}</em>
                              </div>
                              <label className="study-milestone-check">
                                <input
                                  type="checkbox"
                                  checked={m.status === 'done'}
                                  onChange={(e) =>
                                    void updateStatus(m.id, e.target.checked ? 'done' : 'todo')
                                  }
                                />
                                Reached
                              </label>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="study-plan-kanban">
                    {KANBAN_COLUMNS.map((col) => {
                      const colDays = dayGroups.filter((g) => g.status === col.status)
                      return (
                        <section key={col.status} className="kanban-column">
                          <h3>
                            {col.label}
                            <em>{colDays.length}</em>
                          </h3>
                          <ul>
                            {colDays.map((group) => (
                              <li key={group.day} className="kanban-card">
                                <div className="kanban-card-top">
                                  <strong>Day {group.day}</strong>
                                  <span className="study-milestone-goal">
                                    {group.doneCount}/{group.items.length} books
                                  </span>
                                </div>
                                <ul className="kanban-day-books">
                                  {group.items.map((m) => (
                                    <li key={m.id}>
                                      <strong>{m.bookTitle}</strong>
                                      <span>{m.targetLabel}</span>
                                    </li>
                                  ))}
                                </ul>
                                <div className="kanban-card-actions">
                                  {col.status !== 'todo' && (
                                    <button type="button" className="text-btn" onClick={() => void updateDay(group.day, 'todo')}>
                                      To do
                                    </button>
                                  )}
                                  {col.status !== 'doing' && (
                                    <button type="button" className="text-btn" onClick={() => void updateDay(group.day, 'doing')}>
                                      In progress
                                    </button>
                                  )}
                                  {col.status !== 'done' && (
                                    <button type="button" className="text-btn" onClick={() => void updateDay(group.day, 'done')}>
                                      Day done
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
