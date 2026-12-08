import './mapUpsertPolyfill'
import * as pdfjs from 'pdfjs-dist'

/** Absolute asset URLs so the worker can fetch WASM/cmaps on every platform. */
function pdfjsBaseUrl(): URL {
  return new URL('pdfjs/', window.location.href)
}

function assetUrl(subdir: string): string {
  const base = pdfjsBaseUrl()
  return new URL(subdir.endsWith('/') ? subdir : `${subdir}/`, base).href
}

/**
 * Document options shared by web + desktop.
 *
 * disableFontFace MUST stay true for Arabic PDFs that embed fonts like
 * AAAGoldenLotus / Traditional Arabic: FontFace conversion maps glyphs to
 * logical Unicode and fillText draws each char in isolation (looks reversed
 * and disconnected). Path rendering uses the embedded glyph outlines instead.
 */
export function getPdfDocumentOptions() {
  return {
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
    wasmUrl: assetUrl('wasm'),
    disableFontFace: true,
    useSystemFonts: false,
  }
}

/** @deprecated use getPdfDocumentOptions() */
export const PDFJS_DOCUMENT_OPTIONS = getPdfDocumentOptions()

let workerReady: Promise<void> | null = null
let workerBlobUrl: string | null = null

/** pdf.js 6 fingerprints call `.toHex()` on Uint8Array — shim until upstream fixes it. */
function ensureToHexShim() {
  const proto = Uint8Array.prototype as Uint8Array & { toHex?: () => string }
  if (proto.toHex) return
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    value: function toHex(this: Uint8Array) {
      let out = ''
      for (let i = 0; i < this.length; i++) {
        out += this[i]!.toString(16).padStart(2, '0')
      }
      return out
    },
    configurable: true,
  })
}

/**
 * Load worker from static /pdfjs/pdf.worker.min.mjs (raw file, already includes
 * Electron polyfill preamble). Prefer a blob Worker so custom-scheme module
 * workers (pdstudy://) behave like the known-good Electron harness.
 *
 * Never fetch the Vite-transformed `?url` worker — that injects `/@vite/client`
 * and causes "Setting up fake worker failed".
 */
export function ensurePdfWorker(): Promise<void> {
  if (!workerReady) {
    workerReady = (async () => {
      ensureToHexShim()

      const workerUrl = new URL('pdf.worker.min.mjs', pdfjsBaseUrl()).href

      try {
        const res = await fetch(workerUrl)
        if (!res.ok) throw new Error(`PDF worker fetch failed (${res.status})`)
        const source = await res.text()
        // Guard: Vite-dev accidental transform would break blob workers
        if (source.includes('/@vite/client')) {
          throw new Error('Worker source was Vite-transformed; refusing blob')
        }
        if (workerBlobUrl) URL.revokeObjectURL(workerBlobUrl)
        workerBlobUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
        const worker = new Worker(workerBlobUrl, { type: 'module' })
        worker.addEventListener('error', (err) => {
          console.warn('[PDStudy] PDF worker error', err.message || err.filename || err)
        })
        pdfjs.GlobalWorkerOptions.workerPort = worker
      } catch (err) {
        console.warn('[PDStudy] Blob PDF worker failed, using direct URL worker', err)
        const worker = new Worker(workerUrl, { type: 'module' })
        worker.addEventListener('error', (e) => {
          console.warn('[PDStudy] PDF worker error', e.message || e.filename || e)
        })
        pdfjs.GlobalWorkerOptions.workerPort = worker
      }
    })()
  }
  return workerReady
}

void ensurePdfWorker()

export { pdfjs }
