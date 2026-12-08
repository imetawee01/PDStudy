import { useEffect, useMemo, useState } from 'react'
import type { MilestoneStatus, ReaderSettings, StudyMilestone, StudyPlan } from '../types'
import {
  buildLlmStudyPlan,
  buildSimpleStudyPlan,
  setMilestoneStatus,
  studyPlanProgress,
} from '../lib/studyPlan'

type PlanView = 'bars' | 'kanban'

interface StudyPlanOrganizerProps {
  bookTitle: string
  plan: StudyPlan | null | undefined
  settings: ReaderSettings
  /** Prefill / require page targets when known (e.g. detected PDF pages) */
  suggestedPageCount?: number | null
  detectingPages?: boolean
  onClose: () => void
  onSave: (plan: StudyPlan | null) => Promise<void> | void
  onOpenLlmSettings?: () => void
}

const KANBAN_COLUMNS: { status: MilestoneStatus; label: string }[] = [
  { status: 'todo', label: 'To do' },
  { status: 'doing', label: 'In progress' },
  { status: 'done', label: 'Done' },
]

function pagesPerDayLabel(totalPages: number, totalDays: number): string {
  const avg = totalPages / Math.max(1, totalDays)
  const rounded = avg >= 10 ? Math.round(avg) : Math.round(avg * 10) / 10
  return `About ${rounded} pages/day`
}

export function StudyPlanOrganizer({
  bookTitle,
  plan,
  settings,
  suggestedPageCount = null,
  detectingPages = false,
  onClose,
  onSave,
  onOpenLlmSettings,
}: StudyPlanOrganizerProps) {
  const [view, setView] = useState<PlanView>('bars')
  const [totalDays, setTotalDays] = useState(plan?.totalDays || 14)
  const [totalPages, setTotalPages] = useState(
    suggestedPageCount && suggestedPageCount > 0 ? String(suggestedPageCount) : '',
  )
  const [focus, setFocus] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<StudyPlan | null>(plan ?? null)

  useEffect(() => {
    if (suggestedPageCount && suggestedPageCount > 0) {
      setTotalPages(String(suggestedPageCount))
    }
  }, [suggestedPageCount])

  const progress = useMemo(() => studyPlanProgress(draft), [draft])
  const pageCount = Number(totalPages)
  const hasPageCount = Number.isFinite(pageCount) && pageCount > 0
  const planHasPageTargets = Boolean(draft?.milestones.some((m) => m.pageStart || m.targetLabel))

  const persist = async (next: StudyPlan | null) => {
    setDraft(next)
    await onSave(next)
  }

  const createSimple = async () => {
    setError('')
    if (!hasPageCount) {
      setError('Enter total pages so each day gets a clear page goal (e.g. Pages 1–18).')
      return
    }
    setBusy(true)
    try {
      const next = buildSimpleStudyPlan({
        bookTitle,
        totalDays,
        totalPages: pageCount,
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
    if (!hasPageCount) {
      setError('Enter total pages so the AI can split reading goals by page.')
      return
    }
    setBusy(true)
    try {
      const next = await buildLlmStudyPlan({
        bookTitle,
        totalDays,
        totalPages: pageCount,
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
    const next = setMilestoneStatus(draft, milestoneId, status)
    await persist(next)
  }

  const clearPlan = async () => {
    if (!window.confirm('Delete this study plan? Progress will be lost.')) return
    await persist(null)
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog study-plan-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
        aria-labelledby="study-plan-title"
      >
        <header className="dialog-header">
          <div>
            <h2 id="study-plan-title">Study plan</h2>
            <p className="study-plan-book">{bookTitle}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {!draft ? (
          <div className="study-plan-create">
            <p className="study-plan-lead">
              Set how many days you need, and the book’s total pages. Each milestone will tell you
              exactly which pages to finish that day. Mark <strong>Done</strong> when you reach that
              page goal.
            </p>

            <label className="form-field">
              <span>Days to finish</span>
              <input
                type="number"
                min={1}
                max={365}
                value={totalDays}
                onChange={(e) => setTotalDays(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>

            <label className="form-field">
              <span>Total pages (required for page goals)</span>
              <input
                type="number"
                min={1}
                placeholder="e.g. 240"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
              />
              {detectingPages && <small className="field-hint">Detecting PDF page count…</small>}
              {!detectingPages && suggestedPageCount ? (
                <small className="field-hint">Detected from PDF: {suggestedPageCount} pages</small>
              ) : null}
              {hasPageCount && (
                <small className="field-hint">{pagesPerDayLabel(pageCount, totalDays)}</small>
              )}
            </label>

            <label className="form-field">
              <span>Focus for AI plan (optional)</span>
              <input
                type="text"
                placeholder="e.g. exam prep, vocabulary, concepts"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <div className="study-plan-create-actions">
              <button type="button" className="btn primary" disabled={busy} onClick={() => void createSimple()}>
                {busy ? 'Creating…' : 'Create simple plan'}
              </button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => void createWithAi()}>
                Plan with local AI
              </button>
              {onOpenLlmSettings && (
                <button type="button" className="text-btn" onClick={onOpenLlmSettings}>
                  AI settings
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="study-plan-body">
            <div className="study-plan-summary">
              <div className="study-plan-summary-top">
                <p>{draft.summary || `${draft.totalDays}-day plan`}</p>
                <span className="study-plan-source">
                  {draft.source === 'llm' ? 'AI plan' : draft.source === 'simple' ? 'Simple plan' : 'Custom'}
                </span>
              </div>
              <div className="study-plan-progress-meta">
                <strong>
                  {progress.done}/{progress.total} milestones
                </strong>
                <span>{Math.round(progress.ratio * 100)}% complete</span>
              </div>
              <div className="study-plan-overall-bar" role="progressbar" aria-valuenow={Math.round(progress.ratio * 100)}>
                <span style={{ width: `${progress.ratio * 100}%` }} />
              </div>
              <p className="study-plan-how">
                {planHasPageTargets
                  ? 'Each day shows the pages you must finish. When you reach that page range in the book, check Done.'
                  : 'This plan has no page targets yet. Enter total pages below and rebuild to get daily page goals.'}
              </p>
            </div>

            {!planHasPageTargets && (
              <div className="study-plan-warning">
                No page goals on this plan. Add total pages and rebuild so milestones say e.g. “Pages 1–18”.
              </div>
            )}

            <div className="study-plan-toolbar">
              <div className="study-plan-view-toggle" role="tablist">
                <button
                  type="button"
                  className={view === 'bars' ? 'active' : ''}
                  role="tab"
                  aria-selected={view === 'bars'}
                  onClick={() => setView('bars')}
                >
                  Bars
                </button>
                <button
                  type="button"
                  className={view === 'kanban' ? 'active' : ''}
                  role="tab"
                  aria-selected={view === 'kanban'}
                  onClick={() => setView('kanban')}
                >
                  Kanban
                </button>
              </div>
              <button type="button" className="text-btn danger" onClick={() => void clearPlan()}>
                Delete plan
              </button>
            </div>

            {view === 'bars' ? (
              <ul className="study-plan-bars">
                {draft.milestones.map((m) => (
                  <MilestoneBarRow key={m.id} milestone={m} onStatus={updateStatus} />
                ))}
              </ul>
            ) : (
              <div className="study-plan-kanban">
                {KANBAN_COLUMNS.map((col) => (
                  <section key={col.status} className="kanban-column">
                    <h3>
                      {col.label}
                      <em>
                        {draft.milestones.filter((m) => m.status === col.status).length}
                      </em>
                    </h3>
                    <ul>
                      {draft.milestones
                        .filter((m) => m.status === col.status)
                        .map((m) => (
                          <li key={m.id} className="kanban-card">
                            <div className="kanban-card-top">
                              <strong>
                                Day {m.day}: {m.title}
                              </strong>
                              <MilestoneGoal milestone={m} />
                            </div>
                            <p>{m.description}</p>
                            <div className="kanban-card-actions">
                              {col.status !== 'todo' && (
                                <button type="button" className="text-btn" onClick={() => void updateStatus(m.id, 'todo')}>
                                  To do
                                </button>
                              )}
                              {col.status !== 'doing' && (
                                <button type="button" className="text-btn" onClick={() => void updateStatus(m.id, 'doing')}>
                                  In progress
                                </button>
                              )}
                              {col.status !== 'done' && (
                                <button type="button" className="text-btn" onClick={() => void updateStatus(m.id, 'done')}>
                                  Mark reached
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}

            {error && <p className="form-error">{error}</p>}

            <div className="study-plan-rebuild">
              <p>Rebuild with page goals</p>
              <div className="study-plan-rebuild-fields">
                <label>
                  Days
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={totalDays}
                    onChange={(e) => setTotalDays(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label>
                  Total pages
                  <input
                    type="number"
                    min={1}
                    value={totalPages}
                    placeholder="required"
                    onChange={(e) => setTotalPages(e.target.value)}
                  />
                </label>
              </div>
              {hasPageCount && (
                <small className="field-hint">{pagesPerDayLabel(pageCount, totalDays)}</small>
              )}
              <div className="study-plan-create-actions">
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void createSimple()}>
                  Rebuild simple
                </button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void createWithAi()}>
                  Rebuild with AI
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function MilestoneGoal({ milestone }: { milestone: StudyMilestone }) {
  if (milestone.pageStart && milestone.pageEnd) {
    const count = milestone.pageEnd - milestone.pageStart + 1
    return (
      <span className="study-milestone-goal">
        Goal: pages {milestone.pageStart}–{milestone.pageEnd} ({count} page{count === 1 ? '' : 's'})
      </span>
    )
  }
  if (milestone.targetLabel) {
    return <span className="study-milestone-goal">Goal: {milestone.targetLabel}</span>
  }
  return <span className="study-milestone-goal muted">No page goal set</span>
}

function MilestoneBarRow({
  milestone,
  onStatus,
}: {
  milestone: StudyMilestone
  onStatus: (id: string, status: MilestoneStatus) => void
}) {
  const fill =
    milestone.status === 'done' ? 100 : milestone.status === 'doing' ? 55 : 8

  return (
    <li className={`study-milestone-row status-${milestone.status}`}>
      <div className="study-milestone-head">
        <div>
          <strong>
            Day {milestone.day}: {milestone.title}
          </strong>
          <MilestoneGoal milestone={milestone} />
        </div>
        <label className="study-milestone-check">
          <input
            type="checkbox"
            checked={milestone.status === 'done'}
            onChange={(e) => onStatus(milestone.id, e.target.checked ? 'done' : 'todo')}
          />
          Reached
        </label>
      </div>
      <p>{milestone.description}</p>
      <div className="study-milestone-bar">
        <span style={{ width: `${fill}%` }} />
      </div>
      <div className="study-milestone-actions">
        <button
          type="button"
          className={`text-btn ${milestone.status === 'todo' ? 'active-status' : ''}`}
          onClick={() => onStatus(milestone.id, 'todo')}
        >
          To do
        </button>
        <button
          type="button"
          className={`text-btn ${milestone.status === 'doing' ? 'active-status' : ''}`}
          onClick={() => onStatus(milestone.id, 'doing')}
        >
          In progress
        </button>
        <button
          type="button"
          className={`text-btn ${milestone.status === 'done' ? 'active-status' : ''}`}
          onClick={() => onStatus(milestone.id, 'done')}
        >
          Reached
        </button>
      </div>
    </li>
  )
}
