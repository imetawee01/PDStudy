import { useEffect, useRef, useState } from 'react'
import type { MilestoneReadingProgress } from '../lib/readingProgress'
import { DEFAULT_QUICK_PANEL, type QuickPanelLayout, type QuickPanelPlace, type SidePanel } from '../types'

interface QuickActionsPanelProps {
  layout: QuickPanelLayout
  speaking: boolean
  speechRate: number
  noteCount: number
  dictCount: number
  panel: SidePanel
  hasSelection: boolean
  onLayoutChange: (layout: QuickPanelLayout) => void
  onRead: () => void
  onStop: () => void
  onRepeat: () => void
  onTranslate: () => void
  onSearch: () => void
  onPanel: (panel: SidePanel) => void
  onRateChange: (rate: number) => void
  onUploadNew: () => void
  handActive: boolean
  onToggleHand: () => void
  regionActive?: boolean
  onToggleRegion?: () => void
  libraryMode?: boolean
  /** Live milestone progress as the reader scrolls pages */
  milestoneProgress?: MilestoneReadingProgress | null
  onOpenStudyPlan?: () => void
}

const PLACES: { id: QuickPanelPlace; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'free', label: 'Free' },
]

export function QuickActionsPanel({
  layout,
  speaking,
  speechRate,
  noteCount,
  dictCount,
  panel,
  hasSelection,
  onLayoutChange,
  onRead,
  onStop,
  onRepeat,
  onTranslate,
  onSearch,
  onPanel,
  onRateChange,
  onUploadNew,
  handActive,
  onToggleHand,
  regionActive = false,
  onToggleRegion,
  libraryMode = false,
  milestoneProgress = null,
  onOpenStudyPlan,
}: QuickActionsPanelProps) {
  const safeLayout: QuickPanelLayout = {
    ...DEFAULT_QUICK_PANEL,
    ...(layout ?? {}),
  }
  const panelRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return
      const dx = e.clientX - dragRef.current.startX
      const dy = e.clientY - dragRef.current.startY
      const vw = window.innerWidth || 1
      const vh = window.innerHeight || 1
      const x = Math.min(92, Math.max(8, dragRef.current.originX + (dx / vw) * 100))
      const y = Math.min(90, Math.max(6, dragRef.current.originY + (dy / vh) * 100))
      onLayoutChange({ place: 'free', x, y })
    }

    const onUp = () => {
      dragRef.current = null
      setDragging(false)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [onLayoutChange])

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, select, label')) return
    e.preventDefault()
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: safeLayout.x,
      originY: safeLayout.y,
    }
    setDragging(true)
    onLayoutChange({ ...safeLayout, place: 'free' })
  }

  const placeClass = `place-${safeLayout.place}`
  const freeStyle =
    safeLayout.place === 'free'
      ? { left: `${safeLayout.x}%`, top: `${safeLayout.y}%`, transform: 'translate(-50%, -50%)' }
      : undefined

  return (
    <div
      ref={panelRef}
      className={`quick-panel ${placeClass} ${dragging ? 'is-dragging' : ''} ${collapsed ? 'is-collapsed' : ''}`}
      style={freeStyle}
      role="toolbar"
      aria-label="Quick actions"
    >
      <div className="quick-panel-handle" onPointerDown={startDrag} title="Drag to move">
        <span className="grip" aria-hidden>
          ⋮⋮
        </span>
        <strong>Quick actions</strong>
        <button
          type="button"
          className="quick-icon"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand quick actions' : 'Collapse quick actions'}
        >
          {collapsed ? '▸' : '▾'}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="quick-place-row" aria-label="Panel position">
            {PLACES.map((place) => (
              <button
                key={place.id}
                type="button"
                className={`place-chip ${safeLayout.place === place.id ? 'active' : ''}`}
                onClick={() =>
                  onLayoutChange({
                    ...safeLayout,
                    place: place.id,
                    x: place.id === 'free' ? safeLayout.x : 50,
                    y: place.id === 'top' ? 10 : place.id === 'bottom' ? 88 : 50,
                  })
                }
              >
                {place.label}
              </button>
            ))}
          </div>

          <div className="quick-actions-row">
            {speaking ? (
              <button type="button" className="qa-btn danger" onClick={onStop}>
                Stop
              </button>
            ) : (
              <button type="button" className="qa-btn primary" onClick={onRead}>
                Read
              </button>
            )}
            <button type="button" className="qa-btn" onClick={onRepeat}>
              Repeat
            </button>
            <button
              type="button"
              className="qa-btn"
              onClick={onTranslate}
              disabled={!hasSelection}
              title={hasSelection ? 'Translate selection' : 'Select text first'}
            >
              Translate
            </button>
            <button
              type="button"
              className="qa-btn"
              onClick={onSearch}
              disabled={!hasSelection}
              title={hasSelection ? 'Search selection' : 'Select text first'}
            >
              Search
            </button>
            <button
              type="button"
              className={`qa-btn ${panel === 'notes' ? 'active' : ''}`}
              onClick={() => onPanel(panel === 'notes' ? 'none' : 'notes')}
            >
              Notes ({noteCount})
            </button>
            <button
              type="button"
              className={`qa-btn ${panel === 'dictionary' ? 'active' : ''}`}
              onClick={() => onPanel(panel === 'dictionary' ? 'none' : 'dictionary')}
            >
              Dictionary ({dictCount})
            </button>
            <button
              type="button"
              className={`qa-btn ${handActive ? 'active' : ''}`}
              onClick={onToggleHand}
              title="Move hand over words to highlight; click & drag to save"
            >
              {handActive ? 'Hand on' : 'Hand'}
            </button>
            {onToggleRegion && (
              <button
                type="button"
                className={`qa-btn ${regionActive ? 'active' : ''}`}
                onClick={onToggleRegion}
                title="Drag a rectangle to highlight — works on scanned Arabic PDFs"
              >
                {regionActive ? 'Area on' : 'Area'}
              </button>
            )}
            <button type="button" className="qa-btn" onClick={onUploadNew}>
              {libraryMode ? 'Library' : 'New file'}
            </button>
          </div>

          <label className="quick-speed">
            <span>Speed</span>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={speechRate}
              onChange={(e) => onRateChange(Number(e.target.value))}
            />
            <em>{speechRate.toFixed(1)}×</em>
          </label>

          {milestoneProgress && (
            <button
              type="button"
              className="quick-milestone"
              onClick={onOpenStudyPlan}
              title="Open study plan"
            >
              <div className="quick-milestone-top">
                <strong>{milestoneProgress.label}</strong>
                <span>p.{milestoneProgress.currentPage}</span>
              </div>
              <div
                className="quick-milestone-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(milestoneProgress.ratio * 100)}
              >
                <span style={{ width: `${Math.round(milestoneProgress.ratio * 100)}%` }} />
              </div>
              <div className="quick-milestone-meta">
                <span>
                  {milestoneProgress.pagesDoneInMilestone}/{milestoneProgress.pagesInMilestone} pages
                  in milestone
                </span>
                <em>{Math.round(milestoneProgress.ratio * 100)}%</em>
              </div>
            </button>
          )}
        </>
      )}
    </div>
  )
}
