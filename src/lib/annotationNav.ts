import type { DocType, HighlightRect } from '../types'

export interface AnnotationAnchor {
  rects?: HighlightRect[]
  markId?: string
}

/** Scroll the reader so a note/dictionary/highlight anchor is in view. */
export function scrollToAnnotation(
  host: HTMLElement,
  docType: DocType,
  anchor: AnnotationAnchor,
): boolean {
  if (anchor.markId) {
    const mark = host.querySelector(`mark[data-hl="${anchor.markId}"]`) as HTMLElement | null
    if (mark) {
      mark.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      flashElement(mark)
      return true
    }
  }

  const first = anchor.rects?.[0]
  if (!first) return false

  if (docType === 'pdf') {
    const page = host.querySelector(
      `.pdf-page[data-page-index="${first.pageIndex}"]`,
    ) as HTMLElement | null
    if (!page) return false

    const pageTop = page.offsetTop
    const targetY = pageTop + first.top * page.offsetHeight - host.clientHeight * 0.28
    host.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' })

    // Brief pulse overlay on the page region
    window.setTimeout(() => {
      const pageBox = page.getBoundingClientRect()
      const hostBox = host.getBoundingClientRect()
      const pulse = document.createElement('div')
      pulse.className = 'annotation-jump-pulse'
      pulse.style.left = `${pageBox.left - hostBox.left + host.scrollLeft + first.left * pageBox.width}px`
      pulse.style.top = `${pageBox.top - hostBox.top + host.scrollTop + first.top * pageBox.height}px`
      pulse.style.width = `${Math.max(first.width * pageBox.width, 24)}px`
      pulse.style.height = `${Math.max(first.height * pageBox.height, 18)}px`
      host.appendChild(pulse)
      window.setTimeout(() => pulse.remove(), 1200)
    }, 280)

    return true
  }

  const viewer = host.querySelector('.word-viewer') as HTMLElement | null
  if (!viewer) return false
  const targetY =
    viewer.offsetTop + first.top * viewer.offsetHeight - host.clientHeight * 0.28
  host.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' })
  return true
}

function flashElement(el: HTMLElement) {
  el.classList.add('is-jump-target')
  window.setTimeout(() => el.classList.remove('is-jump-target'), 1200)
}
