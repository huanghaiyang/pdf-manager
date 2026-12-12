import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export const PDFJS_CMAP_URL = '/api/pdfjs/cmaps/'
export const PDFJS_STANDARD_FONTS_URL = '/api/pdfjs/standard_fonts/'

export type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
export { pdfjsLib }

export function loadPdf(url: string, extra: Record<string, unknown> = {}) {
  return pdfjsLib.getDocument({
    url,
    cMapUrl: PDFJS_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDFJS_STANDARD_FONTS_URL,
    isEvalSupported: false,
    ...extra
  })
}