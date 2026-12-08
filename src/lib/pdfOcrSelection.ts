import type { HighlightRect } from '../types'
import { normalizeSelectedText } from './selection'

type TesseractWorker = {
  recognize: (image: HTMLCanvasElement | string) => Promise<{ data: { text: string } }>
  terminate: () => Promise<void>
}

let workerPromise: Promise<TesseractWorker> | null = null

async function getOcrWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js')
      const worker = await createWorker('ara+eng', 1, {
        // Keep logs quiet in production UI
        logger: () => undefined,
      })
      return worker as unknown as TesseractWorker
    })().catch((err) => {
      workerPromise = null
      throw err
    })
  }
  return workerPromise
}

function cropPageRectsToCanvas(rects: HighlightRect[]): HTMLCanvasElement | null {
  if (!rects.length) return null

  const byPage = new Map<number, HighlightRect[]>()
  for (const r of rects) {
    const list = byPage.get(r.pageIndex) ?? []
    list.push(r)
    byPage.set(r.pageIndex, list)
  }

  const strips: HTMLCanvasElement[] = []

  for (const [pageIndex, pageRects] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const pageEl = document.querySelector(
      `.pdf-page[data-page-index="${pageIndex}"]`,
    ) as HTMLElement | null
    const src = pageEl?.querySelector('canvas.pdf-canvas') as HTMLCanvasElement | null
    if (!src || !pageEl) continue

    const pageBox = pageEl.getBoundingClientRect()
    // Union of rects on this page (percent → CSS pixels → canvas pixels)
    let minL = Infinity
    let minT = Infinity
    let maxR = -Infinity
    let maxB = -Infinity
    for (const r of pageRects) {
      const left = r.left * pageBox.width
      const top = r.top * pageBox.height
      const right = left + r.width * pageBox.width
      const bottom = top + r.height * pageBox.height
      minL = Math.min(minL, left)
      minT = Math.min(minT, top)
      maxR = Math.max(maxR, right)
      maxB = Math.max(maxB, bottom)
    }

    const pad = 4
    minL = Math.max(0, minL - pad)
    minT = Math.max(0, minT - pad)
    maxR = Math.min(pageBox.width, maxR + pad)
    maxB = Math.min(pageBox.height, maxB + pad)

    const scaleX = src.width / pageBox.width
    const scaleY = src.height / pageBox.height
    const sx = Math.floor(minL * scaleX)
    const sy = Math.floor(minT * scaleY)
    const sw = Math.max(1, Math.ceil((maxR - minL) * scaleX))
    const sh = Math.max(1, Math.ceil((maxB - minT) * scaleY))

    // Upscale slightly for OCR
    const outScale = 2
    const strip = document.createElement('canvas')
    strip.width = sw * outScale
    strip.height = sh * outScale
    const ctx = strip.getContext('2d')
    if (!ctx) continue
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, strip.width, strip.height)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, strip.width, strip.height)
    strips.push(strip)
  }

  if (!strips.length) return null
  if (strips.length === 1) return strips[0]!

  const gap = 8
  const width = Math.max(...strips.map((s) => s.width))
  const height = strips.reduce((sum, s) => sum + s.height, 0) + gap * (strips.length - 1)
  const merged = document.createElement('canvas')
  merged.width = width
  merged.height = height
  const ctx = merged.getContext('2d')
  if (!ctx) return strips[0]!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  let y = 0
  for (const strip of strips) {
    ctx.drawImage(strip, 0, y)
    y += strip.height + gap
  }
  return merged
}

export async function ocrPdfSelectionRects(rects: HighlightRect[]): Promise<string> {
  const image = cropPageRectsToCanvas(rects)
  if (!image) return ''

  try {
    const worker = await getOcrWorker()
    const {
      data: { text },
    } = await worker.recognize(image)
    return normalizeSelectedText(text.replace(/\n+/g, ' '))
  } catch (err) {
    console.warn('[PDStudy] PDF OCR failed', err)
    return ''
  }
}
