import { useEffect, useRef, useState } from 'react'
import { nanoid } from 'nanoid'
import {
  applyPermanentWordMarks,
  buildWordIndex,
  clearHoverPreview,
  moveCurrentWordMark,
  rectsToPdfHighlight,
  resolveCurrentWordFast,
  type WordHit,
  type WordIndex,
} from '../lib/handHighlight'
import type { DocType, Highlight } from '../types'
import { HIGHLIGHT_COLORS } from '../types'

interface HighlightHandProps {
  active: boolean
  documentId: string
  docType: DocType
  readerRef: React.RefObject<HTMLElement | null>
  color: string
  onColorChange: (color: string) => void
  onSave: (highlights: Highlight[]) => void
  onDeactivate: () => void
}

export function HighlightHand({
  active,
  documentId,
  docType,
  readerRef,
  color,
  onColorChange,
  onSave,
  onDeactivate,
}: HighlightHandProps) {
  const [painting, setPainting] = useState(false)
  const [hoverWord, setHoverWord] = useState('')
  const paintedKeysRef = useRef<Set<string>>(new Set())
  const strokeHitsRef = useRef<Map<string, WordHit>>(new Map())
  const paintingRef = useRef(false)
  const indexRef = useRef<WordIndex>({ words: [], bySpan: new Map() })
  const currentIndexRef = useRef(-1)
  const currentKeyRef = useRef('')
  const lastPointRef = useRef({ x: 0, y: 0 })
  const cursorRef = useRef<HTMLDivElement>(null)
  const hintRef = useRef<HTMLSpanElement>(null)
  const markRef = useRef<HTMLDivElement | null>(null)
  const colorRef = useRef(color)
  const rafRef = useRef(0)
  const pendingRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    colorRef.current = color
    const host = readerRef.current
    if (active && host && currentIndexRef.current >= 0) {
      const hit = indexRef.current.words[currentIndexRef.current]
      if (hit) moveCurrentWordMark(host, hit, color, markRef)
    }
  }, [color, active, readerRef])

  useEffect(() => {
    paintingRef.current = painting
    cursorRef.current?.classList.toggle('is-painting', painting)
  }, [painting])

  useEffect(() => {
    if (!active) {
      const host = readerRef.current
      if (host) clearHoverPreview(host)
      markRef.current = null
      setHoverWord('')
      setPainting(false)
      paintedKeysRef.current.clear()
      strokeHitsRef.current.clear()
      indexRef.current = { words: [], bySpan: new Map() }
      currentIndexRef.current = -1
      currentKeyRef.current = ''
      return
    }

    let scrollTimer = 0
    const rebuild = () => {
      const host = readerRef.current
      if (!host) return
      indexRef.current = buildWordIndex(host)
    }

    rebuild()
    // Rebuild after PDF text layer finishes a moment later
    const boot = window.setTimeout(rebuild, 400)
    const boot2 = window.setTimeout(rebuild, 1200)

    const onScroll = () => {
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(rebuild, 120)
    }

    const host = readerRef.current
    host?.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      window.clearTimeout(boot)
      window.clearTimeout(boot2)
      window.clearTimeout(scrollTimer)
      host?.removeEventListener('scroll', onScroll)
    }
  }, [active, readerRef, documentId, docType])

  useEffect(() => {
    if (!active) return

    const syncHint = (text: string) => {
      setHoverWord(text)
      if (hintRef.current) {
        hintRef.current.textContent = text
          ? `Current word: “${text}”${paintingRef.current ? ' · saving as you go' : ''}`
          : 'Move hand — highlight follows each word'
      }
    }

    const applyPointer = (x: number, y: number) => {
      const host = readerRef.current
      if (!host) return

      if (cursorRef.current) {
        const rot = paintingRef.current ? -28 : -18
        cursorRef.current.style.transform = `translate3d(${x + 8}px, ${y + 8}px, 0) rotate(${rot}deg)`
      }

      const prev = lastPointRef.current
      const dx = x - prev.x
      const dy = y - prev.y
      lastPointRef.current = { x, y }

      if (!indexRef.current.words.length) {
        indexRef.current = buildWordIndex(host)
      }

      const hit = resolveCurrentWordFast(
        indexRef.current,
        x,
        y,
        currentIndexRef.current,
        dx,
        dy,
      )

      if (!hit) {
        if (currentKeyRef.current) {
          currentIndexRef.current = -1
          currentKeyRef.current = ''
          syncHint('')
        }
        moveCurrentWordMark(host, null, colorRef.current, markRef)
        return
      }

      const changed = hit.key !== currentKeyRef.current
      currentIndexRef.current = hit.index
      currentKeyRef.current = hit.key
      if (changed) syncHint(hit.text)
      moveCurrentWordMark(host, hit, colorRef.current, markRef)

      if (paintingRef.current && !strokeHitsRef.current.has(hit.key)) {
        strokeHitsRef.current.set(hit.key, hit)
      }
    }

    const onMove = (e: PointerEvent) => {
      pendingRef.current = { x: e.clientX, y: e.clientY }
      if (rafRef.current) return
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0
        const p = pendingRef.current
        if (p) applyPointer(p.x, p.y)
      })
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest('.quick-panel, .toolbar, .side-panel, .dialog, .context-menu, .hand-toolbar')) {
        return
      }

      const host = readerRef.current
      if (!host) return
      if (!host.contains(target) && !target.closest('.hand-cursor')) return

      paintingRef.current = true
      setPainting(true)
      strokeHitsRef.current.clear()
      lastPointRef.current = { x: e.clientX, y: e.clientY }
      applyPointer(e.clientX, e.clientY)

      const current = indexRef.current.words[currentIndexRef.current]
      if (current) strokeHitsRef.current.set(current.key, current)
      e.preventDefault()
    }

    const finishStroke = () => {
      if (!paintingRef.current) return
      paintingRef.current = false
      setPainting(false)

      const host = readerRef.current
      const hits = Array.from(strokeHitsRef.current.values())
      strokeHitsRef.current.clear()

      const current =
        currentIndexRef.current >= 0 ? indexRef.current.words[currentIndexRef.current] : null
      if (host) moveCurrentWordMark(host, current ?? null, colorRef.current, markRef)

      if (!hits.length) return

      const now = Date.now()
      const saved: Highlight[] = []

      if (docType === 'pdf') {
        hits.forEach((hit) => {
          if (paintedKeysRef.current.has(hit.key)) return
          paintedKeysRef.current.add(hit.key)
          saved.push({
            id: nanoid(),
            documentId,
            text: hit.text,
            color: colorRef.current,
            createdAt: now,
            rects: rectsToPdfHighlight(hit.rects),
          })
        })
      } else {
        const markId = nanoid()
        applyPermanentWordMarks(hits, colorRef.current, markId)
        saved.push({
          id: nanoid(),
          documentId,
          text: hits.map((h) => h.text).join(' '),
          color: colorRef.current,
          createdAt: now,
          markId,
        })
      }

      if (saved.length) onSave(saved)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', finishStroke)
    window.addEventListener('pointercancel', finishStroke)

    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', finishStroke)
      window.removeEventListener('pointercancel', finishStroke)
    }
  }, [active, documentId, docType, onSave, readerRef])

  if (!active) return null

  return (
    <>
      <div
        ref={cursorRef}
        className={`hand-cursor ${painting ? 'is-painting' : ''}`}
        aria-hidden
      >
        <svg width="44" height="44" viewBox="0 0 64 64" fill="none">
          <path
            d="M28 8c-2 0-3.5 1.6-3.5 3.6V30l-4.2-3.2c-2-1.5-4.8-.8-5.8 1.4-1 2.1.1 4.5 2.2 5.4L30 42.5V54c0 2.2 1.8 4 4 4h10c2.2 0 4-1.8 4-4V28.5c0-2-1.6-3.5-3.5-3.5S41 26.5 41 28.5V14c0-2 1.5-3.5 3.5-3.5S48 12 48 14v12.5c0-2 1.5-3.5 3.5-3.5S55 24.5 55 26.5V36c0 10.5-7 18-17.5 18H30"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="rgba(232,196,124,0.15)"
          />
        </svg>
      </div>

      <div className="hand-toolbar">
        <span className="hand-toolbar-label">Hand highlighter</span>
        <div className="color-palette">
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch ${c === color ? 'active-swatch' : ''}`}
              style={{ background: c }}
              aria-label={`Hand color ${c}`}
              onClick={() => onColorChange(c)}
            />
          ))}
        </div>
        <span className="hand-hint" ref={hintRef}>
          {hoverWord
            ? `Current word: “${hoverWord}”${painting ? ' · saving as you go' : ''}`
            : 'Move hand — highlight follows each word'}
        </span>
        <button type="button" className="btn ghost" onClick={onDeactivate}>
          Done
        </button>
      </div>
    </>
  )
}
