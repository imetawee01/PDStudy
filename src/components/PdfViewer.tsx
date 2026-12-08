import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Highlight, ReaderSettings } from '../types'
import { ensurePdfWorker, getPdfDocumentOptions, pdfjs } from '../lib/pdfjsSetup'

interface PdfViewerProps {
  data: ArrayBuffer
  settings: ReaderSettings
  highlights: Highlight[]
  onTextReady: (text: string) => void
}

interface PageSize {
  width: number
  height: number
}

export function PdfViewer({ data, settings, highlights, onTextReady }: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [pageCount, setPageCount] = useState(0)
  const [renderedCount, setRenderedCount] = useState(0)
  const [pageSizes, setPageSizes] = useState<PageSize[]>([])
  const [error, setError] = useState('')
  const [renderSize, setRenderSize] = useState(settings.fontSize)

  useEffect(() => {
    const timer = window.setTimeout(() => setRenderSize(settings.fontSize), 180)
    return () => window.clearTimeout(timer)
  }, [settings.fontSize])

  useEffect(() => {
    let cancelled = false
    const pagesHost = containerRef.current
    if (!pagesHost) return

    pagesHost.innerHTML = ''
    setError('')
    setPageCount(0)
    setRenderedCount(0)
    setPageSizes([])

    const textLayers: pdfjs.TextLayer[] = []

    const render = async () => {
      try {
        if (!data || data.byteLength < 5) {
          throw new Error('PDF file is empty or missing. Use Edit → Upload file to attach it again.')
        }

        await ensurePdfWorker()
        if (cancelled) return

        const bytes =
          data instanceof ArrayBuffer
            ? new Uint8Array(data.slice(0))
            : new Uint8Array(data as ArrayBuffer)

        // Basic sanity check so we fail clearly instead of hanging
        const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4])
        if (!magic.startsWith('%PDF')) {
          throw new Error('Attached file is not a valid PDF. Upload the original .pdf again.')
        }

        const loadingTask = pdfjs.getDocument({
          data: bytes,
          ...getPdfDocumentOptions(),
        })
        const pdf = await Promise.race([
          loadingTask.promise,
          new Promise<never>((_, reject) => {
            window.setTimeout(
              () => reject(new Error('PDF is taking too long to open. Try re-uploading the file.')),
              45000,
            )
          }),
        ])
        if (cancelled) return

        setPageCount(pdf.numPages)
        const sizes: PageSize[] = []
        const textChunks: string[] = []
        const outputScale = Math.min(2, window.devicePixelRatio || 1)

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum)
          if (cancelled) return

          const scale = Math.max(0.9, renderSize / 13.5)
          const viewport = page.getViewport({ scale })
          sizes.push({ width: viewport.width, height: viewport.height })

          const pageEl = document.createElement('div')
          pageEl.className = 'pdf-page'
          pageEl.dataset.pageIndex = String(pageNum - 1)
          pageEl.style.width = `${viewport.width}px`
          pageEl.style.height = `${viewport.height}px`
          // Keep LTR on the page box so pdf.js glyph positions are not mirrored.
          // Arabic shaping comes from the PDF font paths, not HTML direction.
          pageEl.setAttribute('dir', 'ltr')

          const canvas = document.createElement('canvas')
          // pdf.js fillText mirrors glyphs when canvas inherits dir=rtl (Arabic OS / UI).
          canvas.setAttribute('dir', 'ltr')
          canvas.style.direction = 'ltr'
          const context = canvas.getContext('2d', { alpha: false })
          if (!context) continue
          context.direction = 'ltr'

          canvas.width = Math.floor(viewport.width * outputScale)
          canvas.height = Math.floor(viewport.height * outputScale)
          canvas.style.width = `${viewport.width}px`
          canvas.style.height = `${viewport.height}px`
          canvas.className = 'pdf-canvas'

          const transform =
            outputScale !== 1 ? ([outputScale, 0, 0, outputScale, 0, 0] as const) : undefined

          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, canvas.width, canvas.height)
          pageEl.appendChild(canvas)

          const textLayerDiv = document.createElement('div')
          textLayerDiv.className = 'textLayer'
          textLayerDiv.style.setProperty('--total-scale-factor', String(viewport.scale))
          pageEl.appendChild(textLayerDiv)

          const highlightLayer = document.createElement('div')
          highlightLayer.className = 'pdf-highlight-layer'
          pageEl.appendChild(highlightLayer)

          pagesHost.appendChild(pageEl)

          try {
            // pdf.js 6: pass `canvas` (not canvasContext+canvas together)
            await page.render({
              canvas,
              viewport,
              transform: transform ? [...transform] : undefined,
              background: '#ffffff',
            }).promise
          } catch (pageErr) {
            // Keep a visible empty page rather than aborting the whole book
            console.warn(`PDF page ${pageNum} render failed`, pageErr)
            context.fillStyle = '#f4f1ea'
            context.fillRect(0, 0, canvas.width, canvas.height)
            context.fillStyle = '#5c6b66'
            context.font = `${14 * outputScale}px sans-serif`
            const msg =
              pageErr instanceof Error ? pageErr.message : 'could not be drawn'
            context.fillText(`Page ${pageNum}: ${msg}`.slice(0, 80), 16 * outputScale, 28 * outputScale)
          }

          if (cancelled) return

          try {
            const textLayer = new pdfjs.TextLayer({
              textContentSource: page.streamTextContent({ includeMarkedContent: true }),
              container: textLayerDiv,
              viewport,
            })
            textLayers.push(textLayer)
            await textLayer.render()
            textChunks.push(textLayer.textContentItemsStr.join(' '))
          } catch {
            textChunks.push('')
          }

          if (!cancelled) {
            setRenderedCount(pageNum)
            setPageSizes([...sizes])
            // Publish text progressively so TTS can start early
            if (pageNum === 1 || pageNum % 5 === 0 || pageNum === pdf.numPages) {
              onTextReady(textChunks.join('\n\n'))
            }
          }

          // Yield so the UI can paint between pages (important for large Arabic books)
          await new Promise((r) => window.setTimeout(r, 0))
        }

        if (!cancelled) {
          setPageSizes(sizes)
          onTextReady(textChunks.join('\n\n'))
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to open PDF')
        }
      }
    }

    void render()
    return () => {
      cancelled = true
      textLayers.forEach((layer) => layer.cancel())
    }
  }, [data, onTextReady, renderSize])

  useEffect(() => {
    const host = containerRef.current
    if (!host || !pageSizes.length) return

    host.querySelectorAll('.pdf-highlight-layer').forEach((layer) => {
      layer.innerHTML = ''
    })

    highlights.forEach((hl) => {
      hl.rects?.forEach((rect) => {
        const page = host.querySelector(
          `.pdf-page[data-page-index="${rect.pageIndex}"] .pdf-highlight-layer`,
        )
        if (!page) return
        const size = pageSizes[rect.pageIndex]
        if (!size) return
        const el = document.createElement('div')
        el.className = 'pdf-highlight'
        el.style.background = hl.color
        el.style.left = `${rect.left * size.width}px`
        el.style.top = `${rect.top * size.height}px`
        el.style.width = `${rect.width * size.width}px`
        el.style.height = `${rect.height * size.height}px`
        page.appendChild(el)
      })
    })
  }, [highlights, pageSizes, pageCount])

  if (error) {
    return <div className="viewer-error">{error}</div>
  }

  return (
    <>
      {pageCount > 0 && renderedCount < pageCount && (
        <div className="pdf-loading-bar" aria-live="polite">
          Loading pages {renderedCount}/{pageCount}…
        </div>
      )}
      <div
        className="pdf-viewer"
        ref={containerRef}
        style={
          {
            '--reader-font-size': `${settings.fontSize}px`,
            '--reader-font-color': settings.fontColor,
          } as CSSProperties
        }
      />
    </>
  )
}
