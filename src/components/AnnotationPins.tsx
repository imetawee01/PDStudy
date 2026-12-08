import { useEffect, useState } from 'react'
import type { DictionaryEntry, DocType, Note } from '../types'

interface AnnotationPinsProps {
  docType: DocType
  notes: Note[]
  dictionary: DictionaryEntry[]
  readerRef: React.RefObject<HTMLElement | null>
  onOpenNote: (id: string) => void
  onOpenDictionary: (id: string) => void
}

interface Pin {
  id: string
  kind: 'note' | 'dictionary'
  color: string
  label: string
  left: number
  top: number
}

function pinsFromAnchors(
  host: HTMLElement,
  notes: Note[],
  dictionary: DictionaryEntry[],
  docType: DocType,
): Pin[] {
  const pins: Pin[] = []
  const hostBox = host.getBoundingClientRect()

  const placeFromRects = (
    id: string,
    kind: 'note' | 'dictionary',
    color: string,
    label: string,
    rects: NonNullable<Note['rects']>,
  ) => {
    const first = rects[0]
    if (!first) return

    if (docType === 'pdf') {
      const page = host.querySelector(
        `.pdf-page[data-page-index="${first.pageIndex}"]`,
      ) as HTMLElement | null
      if (!page) return
      const pageBox = page.getBoundingClientRect()
      pins.push({
        id,
        kind,
        color,
        label,
        left: pageBox.left - hostBox.left + host.scrollLeft + (first.left + first.width) * pageBox.width + 4,
        top: pageBox.top - hostBox.top + host.scrollTop + first.top * pageBox.height - 2,
      })
      return
    }

    const viewer = host.querySelector('.word-viewer') as HTMLElement | null
    if (!viewer) return
    const viewerBox = viewer.getBoundingClientRect()
    pins.push({
      id,
      kind,
      color,
      label,
      left:
        viewerBox.left - hostBox.left + host.scrollLeft + (first.left + first.width) * viewerBox.width + 4,
      top: viewerBox.top - hostBox.top + host.scrollTop + first.top * viewerBox.height - 2,
    })
  }

  const placeFromMark = (
    id: string,
    kind: 'note' | 'dictionary',
    color: string,
    label: string,
    markId?: string,
  ) => {
    if (!markId) return
    const mark = host.querySelector(`mark[data-hl="${markId}"]`) as HTMLElement | null
    if (!mark) return
    const box = mark.getBoundingClientRect()
    pins.push({
      id,
      kind,
      color,
      label,
      left: box.right - hostBox.left + host.scrollLeft + 4,
      top: box.top - hostBox.top + host.scrollTop - 2,
    })
  }

  notes.forEach((note) => {
    if (note.rects?.length) {
      placeFromRects(note.id, 'note', note.color, 'N', note.rects)
    } else {
      placeFromMark(note.id, 'note', note.color, 'N', note.markId)
    }
  })

  dictionary.forEach((entry) => {
    if (entry.rects?.length) {
      placeFromRects(entry.id, 'dictionary', entry.color, 'D', entry.rects)
    } else {
      placeFromMark(entry.id, 'dictionary', entry.color, 'D', entry.markId)
    }
  })

  return pins
}

export function AnnotationPins({
  docType,
  notes,
  dictionary,
  readerRef,
  onOpenNote,
  onOpenDictionary,
}: AnnotationPinsProps) {
  const [pins, setPins] = useState<Pin[]>([])

  useEffect(() => {
    const host = readerRef.current
    if (!host) return

    let frame = 0
    const update = () => {
      frame = window.requestAnimationFrame(() => {
        setPins(pinsFromAnchors(host, notes, dictionary, docType))
      })
    }

    update()
    // PDF pages render async — refresh a few times after mount/data changes
    const t1 = window.setTimeout(update, 300)
    const t2 = window.setTimeout(update, 900)
    host.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)

    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      host.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [notes, dictionary, docType, readerRef])

  if (!pins.length) return null

  return (
    <div className="annotation-pins" aria-hidden={false}>
      {pins.map((pin) => (
        <button
          key={`${pin.kind}-${pin.id}`}
          type="button"
          className={`annotation-pin annotation-pin-${pin.kind}`}
          style={{ left: pin.left, top: pin.top, background: pin.color }}
          title={pin.kind === 'note' ? 'Open note' : 'Open dictionary word'}
          aria-label={pin.kind === 'note' ? 'Open note' : 'Open dictionary word'}
          onClick={(e) => {
            e.stopPropagation()
            if (pin.kind === 'note') onOpenNote(pin.id)
            else onOpenDictionary(pin.id)
          }}
        >
          {pin.label}
        </button>
      ))}
    </div>
  )
}
