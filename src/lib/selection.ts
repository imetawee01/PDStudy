import type { HighlightRect } from '../types'

/** Normalize PDF/Word selection strings (newlines, nbsp, extra spaces). */
export function normalizeSelectedText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function getSelectedText(): string {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return ''
  return normalizeSelectedText(selection.toString())
}

export function capturePdfHighlightRects(): HighlightRect[] {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return []

  const range = selection.getRangeAt(0)
  const rects = Array.from(range.getClientRects())
  const result: HighlightRect[] = []

  rects.forEach((rect) => {
    if (rect.width < 1 || rect.height < 1) return

    // Prefer the page that owns the selection node (more reliable than elementFromPoint)
    const anchor =
      range.commonAncestorContainer instanceof Element
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
    let page = anchor?.closest('.pdf-page') as HTMLElement | null

    if (!page) {
      const el = document.elementFromPoint(
        rect.left + Math.min(2, rect.width / 2),
        rect.top + Math.min(2, rect.height / 2),
      )
      page = el?.closest('.pdf-page') as HTMLElement | null
    }
    if (!page) return

    const pageIndex = Number(page.dataset.pageIndex ?? 0)
    const pageBox = page.getBoundingClientRect()
    result.push({
      pageIndex,
      left: (rect.left - pageBox.left) / pageBox.width,
      top: (rect.top - pageBox.top) / pageBox.height,
      width: rect.width / pageBox.width,
      height: rect.height / pageBox.height,
    })
  })

  return result
}

/** Capture selection boxes relative to the Word viewer (pageIndex 0). */
export function captureWordViewerRects(): HighlightRect[] {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return []

  const range = selection.getRangeAt(0)
  const viewer =
    (range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement
    )?.closest('.word-viewer') as HTMLElement | null
  if (!viewer) return []

  const viewerBox = viewer.getBoundingClientRect()
  return Array.from(range.getClientRects())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      pageIndex: 0,
      left: (rect.left - viewerBox.left) / viewerBox.width,
      top: (rect.top - viewerBox.top) / viewerBox.height,
      width: rect.width / viewerBox.width,
      height: rect.height / viewerBox.height,
    }))
}

/** Unwrap Word highlight marks created for the given mark ids. */
export function removeWordHighlightsByMarkIds(markIds: string[]) {
  if (!markIds.length) return
  const idSet = new Set(markIds)
  document.querySelectorAll('mark[data-hl]').forEach((node) => {
    const mark = node as HTMLElement
    const id = mark.dataset.hl
    if (!id || !idSet.has(id)) return
    const parent = mark.parentNode
    if (!parent) return
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    parent.normalize()
  })
}

export function applyWordHighlight(
  color: string,
  markId: string,
  meta?: { noteId?: string; dictionaryId?: string },
): boolean {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false

  const range = selection.getRangeAt(0)
  const wordRoot = (range.commonAncestorContainer as Node).parentElement?.closest('.word-viewer')
  if (!wordRoot) return false

  const decorate = (mark: HTMLElement) => {
    mark.dataset.hl = markId
    mark.style.background = color
    if (meta?.noteId) mark.dataset.noteId = meta.noteId
    if (meta?.dictionaryId) mark.dataset.dictionaryId = meta.dictionaryId
  }

  try {
    const mark = document.createElement('mark')
    decorate(mark)
    range.surroundContents(mark)
    selection.removeAllRanges()
    return true
  } catch {
    try {
      const mark = document.createElement('mark')
      decorate(mark)
      mark.appendChild(range.extractContents())
      range.insertNode(mark)
      selection.removeAllRanges()
      return true
    } catch {
      return false
    }
  }
}
