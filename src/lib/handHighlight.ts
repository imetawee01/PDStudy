import type { HighlightRect } from '../types'

export interface WordHit {
  text: string
  range: Range
  rects: DOMRect[]
  key: string
  index: number
  cx: number
  cy: number
  /** PDF span owner — used for fast local hit-testing */
  span?: HTMLElement
  /** Position inside span as ratios of span width (0–1) */
  relLeft?: number
  relWidth?: number
}

export interface WordIndex {
  words: WordHit[]
  bySpan: Map<HTMLElement, WordHit[]>
}

const measureCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
const measureCtx = measureCanvas?.getContext('2d') ?? null

function getSpanScaleX(span: HTMLElement): number {
  const style = getComputedStyle(span)
  const cssScale = Number.parseFloat(style.getPropertyValue('--scale-x') || '')
  if (Number.isFinite(cssScale) && cssScale > 0) return cssScale
  const transform = style.transform
  if (transform && transform !== 'none') {
    const m = transform.match(/^matrix\(([^,]+)/)
    if (m) {
      const sx = Number.parseFloat(m[1])
      if (Number.isFinite(sx) && Math.abs(sx) > 0.01) return Math.abs(sx)
    }
  }
  return 1
}

function applyProjectedRect(hit: WordHit) {
  if (!hit.span || hit.relLeft == null || hit.relWidth == null) return
  const spanRect = hit.span.getBoundingClientRect()
  const left = spanRect.left + hit.relLeft * spanRect.width
  const width = Math.max(hit.relWidth * spanRect.width, 3)
  const rect = new DOMRect(left, spanRect.top, width, spanRect.height)
  hit.rects = [rect]
  hit.cx = left + width / 2
  hit.cy = spanRect.top + spanRect.height / 2
}

function refreshRangeGeometry(hit: WordHit) {
  try {
    const rects = Array.from(hit.range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
    if (!rects.length) return
    hit.rects = rects
    hit.cx = rects[0].left + rects[0].width / 2
    hit.cy = rects[0].top + rects[0].height / 2
  } catch {
    // range may be detached after DOM edits
  }
}

/** Refresh screen boxes for a small set of words (cheap). */
export function refreshHits(hits: WordHit[]) {
  hits.forEach((hit) => {
    if (hit.span) applyProjectedRect(hit)
    else refreshRangeGeometry(hit)
  })
}

function wordsFromPdfSpan(span: HTMLElement, startIndex: number): WordHit[] {
  const textNode = Array.from(span.childNodes).find((n) => n.nodeType === Node.TEXT_NODE) as
    | Text
    | undefined
  const raw = textNode?.nodeValue ?? span.textContent ?? ''
  if (!raw.trim()) return []

  const spanRect = span.getBoundingClientRect()
  if (spanRect.width <= 0 || spanRect.height <= 0) return []

  const page = span.closest('.pdf-page') as HTMLElement | null
  const keyPrefix = `pdf:${page?.dataset.pageIndex ?? 0}`
  const style = getComputedStyle(span)
  const scaleX = getSpanScaleX(span)

  if (measureCtx) {
    measureCtx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  }

  const measure = (s: string) => {
    if (!measureCtx) return (s.length / Math.max(raw.length, 1)) * spanRect.width
    return measureCtx.measureText(s).width * scaleX
  }

  const results: WordHit[] = []
  const re = /\S+/g
  let match: RegExpExecArray | null
  let cursor = 0
  let xOffset = 0

  while ((match = re.exec(raw))) {
    const gap = raw.slice(cursor, match.index)
    if (gap) xOffset += measure(gap)

    const word = match[0]
    const wordWidth = Math.max(measure(word), 3)
    const relLeft = xOffset / spanRect.width
    const relWidth = wordWidth / spanRect.width
    const left = spanRect.left + xOffset
    const rect = new DOMRect(left, spanRect.top, wordWidth, spanRect.height)

    const range = document.createRange()
    if (textNode) {
      range.setStart(textNode, match.index)
      range.setEnd(textNode, match.index + word.length)
    } else {
      range.selectNodeContents(span)
    }

    const index = startIndex + results.length
    results.push({
      text: word,
      range,
      rects: [rect],
      key: `${keyPrefix}:${word}:${index}`,
      index,
      cx: left + wordWidth / 2,
      cy: spanRect.top + spanRect.height / 2,
      span,
      relLeft,
      relWidth,
    })

    xOffset += wordWidth
    cursor = match.index + word.length
  }

  return results
}

/** Build word index once (expensive). Call on activate / scroll settle / doc change. */
export function buildWordIndex(root: HTMLElement): WordIndex {
  const words: WordHit[] = []
  const bySpan = new Map<HTMLElement, WordHit[]>()

  const layerSpans = root.querySelectorAll('.textLayer span')
  if (layerSpans.length) {
    layerSpans.forEach((node) => {
      const span = node as HTMLElement
      if (!(span.textContent ?? '').trim()) return
      if (span.getAttribute('role') === 'img') return
      const local = wordsFromPdfSpan(span, words.length)
      if (!local.length) return
      bySpan.set(span, local)
      words.push(...local)
    })
    return { words, bySpan }
  }

  const wordRoot = root.querySelector('.word-viewer') ?? root
  const walker = document.createTreeWalker(wordRoot, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    const value = node.nodeValue ?? ''
    const re = /\S+/g
    let match: RegExpExecArray | null
    while ((match = re.exec(value))) {
      const range = document.createRange()
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
      if (!rects.length) continue
      const text = match[0]
      if (text.length > 64) continue
      const first = rects[0]
      const index = words.length
      words.push({
        text,
        range,
        rects,
        key: `txt:${text}:${index}`,
        index,
        cx: first.left + first.width / 2,
        cy: first.top + first.height / 2,
      })
    }
    node = walker.nextNode()
  }

  return { words, bySpan }
}

/** @deprecated use buildWordIndex */
export function collectWords(root: HTMLElement): WordHit[] {
  return buildWordIndex(root).words
}

function pointInRects(x: number, y: number, rects: DOMRect[], pad = 3): boolean {
  return rects.some(
    (r) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad,
  )
}

function pickTightest(matches: WordHit[]): WordHit {
  return matches.reduce((a, b) => (a.rects[0].width <= b.rects[0].width ? a : b))
}

/**
 * Fast current-word resolution:
 * 1) hit-test the PDF/HTML span under the pointer
 * 2) only refresh / search words in that span (or neighbors)
 */
export function resolveCurrentWordFast(
  index: WordIndex,
  x: number,
  y: number,
  prevIndex: number,
  dx: number,
  dy: number,
): WordHit | null {
  const { words, bySpan } = index
  if (!words.length) return null

  // Fast path: span under finger
  const stack = document.elementsFromPoint(x, y)
  const span = stack.find(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el.tagName === 'SPAN' && !!el.closest('.textLayer'),
  )

  if (span && bySpan.has(span)) {
    const local = bySpan.get(span)!
    refreshHits(local)
    const matches = local.filter((w) => pointInRects(x, y, w.rects))
    if (matches.length) return pickTightest(matches)

    // On the line but between words — pick nearest in this span
    let best: WordHit | null = null
    let bestDist = Infinity
    for (const w of local) {
      const d = Math.abs(w.cx - x) + Math.abs(w.cy - y) * 0.25
      if (d < bestDist) {
        bestDist = d
        best = w
      }
    }
    if (best) return best
  }

  // Word HTML / fallback: refresh a small window around previous index
  const windowStart = Math.max(0, prevIndex - 8)
  const windowEnd = Math.min(words.length, Math.max(prevIndex, 0) + 12)
  const slice = words.slice(windowStart, windowEnd)
  refreshHits(slice.length ? slice : words.slice(0, Math.min(40, words.length)))

  const direct = words.filter((w) => pointInRects(x, y, w.rects))
  // Only check refreshed ones for direct hit to stay cheap — also try caret for Word
  if (slice.length) {
    const localHits = slice.filter((w) => pointInRects(x, y, w.rects))
    if (localHits.length) return pickTightest(localHits)
  }
  if (direct.length) return pickTightest(direct)

  if (prevIndex >= 0 && prevIndex < words.length) {
    const current = words[prevIndex]
    refreshHits([current])
    const dominantHorizontal = Math.abs(dx) >= Math.abs(dy)
    if ((dominantHorizontal ? dx > 1 : dy > 1) && prevIndex < words.length - 1) {
      const next = words[prevIndex + 1]
      refreshHits([next])
      if (dominantHorizontal ? x >= current.cx : y >= current.cy) return next
    }
    if ((dominantHorizontal ? dx < -1 : dy < -1) && prevIndex > 0) {
      const prev = words[prevIndex - 1]
      refreshHits([prev])
      if (dominantHorizontal ? x <= current.cx : y <= current.cy) return prev
    }
    if (Math.hypot(x - current.cx, y - current.cy) < 64) return current
  }

  // Nearest among the local window
  let best: WordHit | null = null
  let bestDist = Infinity
  const pool = slice.length ? slice : words.slice(0, 60)
  for (const w of pool) {
    const d = Math.hypot(x - w.cx, y - w.cy)
    if (d < bestDist) {
      bestDist = d
      best = w
    }
  }
  return bestDist < 90 ? best : null
}

export function resolveCurrentWord(
  words: WordHit[],
  x: number,
  y: number,
  prevIndex: number,
  dx: number,
  dy: number,
): WordHit | null {
  return resolveCurrentWordFast(
    { words, bySpan: new Map() },
    x,
    y,
    prevIndex,
    dx,
    dy,
  )
}

export function rectsToPdfHighlight(rects: DOMRect[]): HighlightRect[] {
  const result: HighlightRect[] = []
  rects.forEach((rect) => {
    const el = document.elementFromPoint(
      rect.left + Math.min(2, rect.width / 2),
      rect.top + Math.min(2, rect.height / 2),
    )
    const page = el?.closest('.pdf-page') as HTMLElement | null
    if (!page) return
    const pageBox = page.getBoundingClientRect()
    result.push({
      pageIndex: Number(page.dataset.pageIndex ?? 0),
      left: (rect.left - pageBox.left) / pageBox.width,
      top: (rect.top - pageBox.top) / pageBox.height,
      width: rect.width / pageBox.width,
      height: rect.height / pageBox.height,
    })
  })
  return result
}

/** Move a single reusable highlight mark (no DOM thrashing). */
export function moveCurrentWordMark(
  host: HTMLElement,
  hit: WordHit | null,
  color: string,
  markRef: { current: HTMLDivElement | null },
) {
  if (!hit) {
    if (markRef.current) markRef.current.style.display = 'none'
    return
  }

  const rect = hit.rects[0]
  if (!rect) return
  const hostBox = host.getBoundingClientRect()

  let el = markRef.current
  if (!el || !el.isConnected) {
    el = document.createElement('div')
    el.className = 'hand-hover-mark hand-current-word'
    host.appendChild(el)
    markRef.current = el
  }

  el.style.display = 'block'
  el.style.background = color
  el.style.left = `${rect.left - hostBox.left + host.scrollLeft}px`
  el.style.top = `${rect.top - hostBox.top + host.scrollTop}px`
  el.style.width = `${Math.max(rect.width, 4)}px`
  el.style.height = `${rect.height}px`
}

export function paintCurrentWord(host: HTMLElement, hit: WordHit | null, color: string) {
  clearHoverPreview(host)
  if (!hit?.rects[0]) return
  const markRef = { current: null as HTMLDivElement | null }
  moveCurrentWordMark(host, hit, color, markRef)
}

export function clearHoverPreview(host: HTMLElement) {
  host.querySelectorAll('.hand-hover-mark').forEach((el) => el.remove())
}

export function applyPermanentWordMarks(hits: WordHit[], color: string, markId: string) {
  hits.forEach((hit) => {
    try {
      if (hit.range.startContainer.parentElement?.closest('mark[data-hl]')) return
      const mark = document.createElement('mark')
      mark.dataset.hl = markId
      mark.dataset.hand = '1'
      mark.style.background = color
      hit.range.surroundContents(mark)
    } catch {
      // ignore
    }
  })
}
