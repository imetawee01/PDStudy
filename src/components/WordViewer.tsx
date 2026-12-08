import { useEffect, useRef } from 'react'
import type { Highlight, ReaderSettings } from '../types'

interface WordViewerProps {
  html: string
  settings: ReaderSettings
  highlights: Highlight[]
  onTextReady: (text: string) => void
}

export function WordViewer({ html, settings, highlights, onTextReady }: WordViewerProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.innerHTML = html
    onTextReady(el.innerText || '')
  }, [html, onTextReady])

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Clear previous marks then re-apply by wrapping occurrences (best-effort)
    el.querySelectorAll('mark[data-hl]').forEach((mark) => {
      const parent = mark.parentNode
      if (!parent) return
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
      parent.removeChild(mark)
      parent.normalize()
    })

    highlights.forEach((hl) => {
      if (!hl.markId || !hl.text) return
      wrapFirstMatch(el, hl.text, hl.color, hl.markId)
    })
  }, [highlights, html])

  return (
    <article
      ref={ref}
      className="word-viewer"
      style={{
        fontSize: settings.fontSize,
        color: settings.fontColor,
      }}
    />
  )
}

function wrapFirstMatch(root: HTMLElement, text: string, color: string, markId: string) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    const value = node.nodeValue ?? ''
    const index = value.indexOf(text)
    if (index >= 0 && node.parentElement?.closest('mark[data-hl]')) {
      node = walker.nextNode()
      continue
    }
    if (index >= 0) {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + text.length)
      const mark = document.createElement('mark')
      mark.dataset.hl = markId
      mark.style.background = color
      try {
        range.surroundContents(mark)
      } catch {
        // Skip complex partial-node ranges
      }
      return
    }
    node = walker.nextNode()
  }
}
