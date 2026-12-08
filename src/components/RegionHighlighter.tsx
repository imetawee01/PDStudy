import { useEffect, useRef, useState } from 'react'
import { nanoid } from 'nanoid'
import type { Highlight, HighlightRect } from '../types'
import { HIGHLIGHT_COLORS } from '../types'

interface RegionHighlighterProps {
  active: boolean
  documentId: string
  readerRef: React.RefObject<HTMLElement | null>
  color: string
  onColorChange: (color: string) => void
  onSave: (highlight: Highlight) => void
  onDeactivate: () => void
}

interface DragState {
  page: HTMLElement
  pageIndex: number
  startX: number
  startY: number
  curX: number
  curY: number
}

function clientToPagePercent(page: HTMLElement, clientX: number, clientY: number) {
  const box = page.getBoundingClientRect()
  return {
    x: Math.min(1, Math.max(0, (clientX - box.left) / box.width)),
    y: Math.min(1, Math.max(0, (clientY - box.top) / box.height)),
  }
}

export function RegionHighlighter({
  active,
  documentId,
  readerRef,
  color,
  onColorChange,
  onSave,
  onDeactivate,
}: RegionHighlighterProps) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const colorRef = useRef(color)
  const overlayRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    colorRef.current = color
    if (overlayRef.current) overlayRef.current.style.background = color
  }, [color])

  useEffect(() => {
    dragRef.current = drag
  }, [drag])

  useEffect(() => {
    const host = readerRef.current
    if (!active || !host) {
      setDrag(null)
      overlayRef.current?.remove()
      overlayRef.current = null
      return
    }

    host.classList.add('region-mode')

    const ensureOverlay = (page: HTMLElement) => {
      let layer = page.querySelector('.pdf-region-layer') as HTMLElement | null
      if (!layer) {
        layer = document.createElement('div')
        layer.className = 'pdf-region-layer'
        page.appendChild(layer)
      }
      let box = layer.querySelector('.pdf-region-preview') as HTMLDivElement | null
      if (!box) {
        box = document.createElement('div')
        box.className = 'pdf-region-preview'
        layer.appendChild(box)
      }
      overlayRef.current = box
      box.style.background = colorRef.current
      return box
    }

    const updateOverlay = (state: DragState) => {
      const box = ensureOverlay(state.page)
      const left = Math.min(state.startX, state.curX)
      const top = Math.min(state.startY, state.curY)
      const width = Math.abs(state.curX - state.startX)
      const height = Math.abs(state.curY - state.startY)
      box.style.left = `${left * 100}%`
      box.style.top = `${top * 100}%`
      box.style.width = `${width * 100}%`
      box.style.height = `${height * 100}%`
      box.style.display = width < 0.004 && height < 0.004 ? 'none' : 'block'
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest('.quick-panel, .toolbar, .side-panel, .dialog, .hand-toolbar, .region-toolbar')) {
        return
      }
      const page = target.closest('.pdf-page') as HTMLElement | null
      if (!page) return
      e.preventDefault()
      const p = clientToPagePercent(page, e.clientX, e.clientY)
      const state: DragState = {
        page,
        pageIndex: Number(page.dataset.pageIndex ?? 0),
        startX: p.x,
        startY: p.y,
        curX: p.x,
        curY: p.y,
      }
      setDrag(state)
      updateOverlay(state)
      host.setPointerCapture?.(e.pointerId)
    }

    const onMove = (e: PointerEvent) => {
      const state = dragRef.current
      if (!state) return
      const p = clientToPagePercent(state.page, e.clientX, e.clientY)
      const next = { ...state, curX: p.x, curY: p.y }
      dragRef.current = next
      setDrag(next)
      updateOverlay(next)
    }

    const onUp = () => {
      const state = dragRef.current
      setDrag(null)
      dragRef.current = null
      if (!state) return

      const left = Math.min(state.startX, state.curX)
      const top = Math.min(state.startY, state.curY)
      const width = Math.abs(state.curX - state.startX)
      const height = Math.abs(state.curY - state.startY)

      overlayRef.current?.remove()
      overlayRef.current = null

      // Ignore tiny clicks
      if (width < 0.012 || height < 0.008) return

      const rect: HighlightRect = {
        pageIndex: state.pageIndex,
        left,
        top,
        width,
        height,
      }

      onSave({
        id: nanoid(),
        documentId,
        text: `Area highlight · page ${state.pageIndex + 1}`,
        color: colorRef.current,
        createdAt: Date.now(),
        rects: [rect],
      })
    }

    host.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    return () => {
      host.classList.remove('region-mode')
      host.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      overlayRef.current?.remove()
      overlayRef.current = null
      setDrag(null)
    }
  }, [active, documentId, onSave, readerRef])

  if (!active) return null

  return (
    <div className="region-toolbar" role="toolbar" aria-label="Area highlighter">
      <strong>Area highlight</strong>
      <span className="region-hint">Drag on the page to mark text (works on scanned books)</span>
      <div className="color-palette">
        {HIGHLIGHT_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`swatch ${c === color ? 'active-swatch' : ''}`}
            style={{ background: c }}
            aria-label={`Color ${c}`}
            onClick={() => onColorChange(c)}
          />
        ))}
      </div>
      <button type="button" className="btn ghost" onClick={onDeactivate}>
        Done
      </button>
    </div>
  )
}
