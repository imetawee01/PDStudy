import { ensurePdfWorker, getPdfDocumentOptions, pdfjs } from './pdfjsSetup'

/** Count pages in a PDF ArrayBuffer without rendering. */
export async function countPdfPages(data: ArrayBuffer): Promise<number> {
  await ensurePdfWorker()
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    ...getPdfDocumentOptions(),
  })
  const pdf = await loadingTask.promise
  return pdf.numPages
}
