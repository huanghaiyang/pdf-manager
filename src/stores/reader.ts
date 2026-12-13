import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import { useLibraryStore } from './library'
import type { AnnotationType, OutlineNode, PdfDoc, SearchHit } from '../types'
import { loadPdf, type PDFDocumentProxy } from '../pdf/pdfjs'
import { pdfUrl } from '../api'
import { getPageLines } from '../pdf/textLayout'
import type { PdfView } from '../pixi/PdfView'

export const useReaderStore = defineStore('reader', {
  state: () => ({
    docId: '' as string,
    pdf: null as PDFDocumentProxy | null,
    view: null as PdfView | null,
    loading: false,
    error: '',
    page: 1,
    pageEnd: 0,
    pageCount: 0,
    zoom: 1,
    mode: 'pan' as 'pan' | 'draw',
    drawType: 'highlight' as AnnotationType,
    drawColor: '#f2c14e',
    selectedId: null as string | null,
    panel: 'outline' as 'outline' | 'thumbs' | 'notes' | 'search' | 'ai',
    panelOpen: true,
    outline: [] as OutlineNode[],
    searchQuery: '',
    searchResults: [] as SearchHit[],
    searching: false,
    scannedPages: 0,
    thumbsOpen: false,
    renderCount: 0,
    progressRatio: 0,
    searchToken: 0,
    pageSaveTimer: 0 as number,
    viewSaveTimer: 0 as number
  }),

  getters: {
    doc(state): PdfDoc | null {
      const lib = useLibraryStore()
      return lib.documents.find((d) => d.id === state.docId) || null
    },
    annotations(): import('../types').Annotation[] {
      const doc = this.doc
      if (!doc) return []
      return [...doc.annotations].sort((a, b) => a.page - b.page || a.y - b.y)
    },
    noteCount(): number {
      return this.annotations.filter((a) => !!a.note).length
    },
    hasOutline(): boolean {
      return this.outline.length > 0
    }
  },

  actions: {
    async open(doc: PdfDoc) {
      if (this.docId === doc.id && this.pdf) return
      await this.close()
      this.docId = doc.id
      this.loading = true
      this.error = ''
      this.page = doc.progress?.page || 1
      this.pageEnd = 0
      this.pageCount = doc.pageCount || 0
      this.selectedId = null
      this.searchResults = []
      this.searchQuery = ''
      useLibraryStore().touch(doc)
      try {
        const task = loadPdf(pdfUrl(doc.path))
        const pdf = await task.promise
        if (this.docId !== doc.id) {
          pdf.destroy()
          return
        }
        this.pdf = markRaw(pdf)
        this.pageCount = pdf.numPages
        this.outline = await this.loadOutline(pdf)
        useLibraryStore().updateProgress(doc.id, doc.progress?.page || 1, pdf.numPages)
      } catch (err: any) {
        this.error =
          err?.name === 'PasswordException'
            ? '该 PDF 有密码保护，暂不支持打开'
            : err?.message || 'PDF 打开失败'
      } finally {
        this.loading = false
      }
    },

    async loadOutline(pdf: PDFDocumentProxy): Promise<OutlineNode[]> {
      const raw = await pdf.getOutline().catch(() => null)
      if (!raw || !raw.length) return []
      const build = async (items: any[], depth = 0): Promise<OutlineNode[]> => {
        const result: OutlineNode[] = []
        for (const item of items) {
          let page: number | null = null
          try {
            let dest = item.dest
            if (typeof dest === 'string') dest = await pdf.getDestination(dest)
            if (Array.isArray(dest) && dest[0]) {
              const index = await pdf.getPageIndex(dest[0])
              page = index + 1
            }
          } catch {
            page = null
          }
          result.push({
            title: String(item.title || '')
              .replace(/[\u0000-\u001F\u007F\uE000-\uF8FF]/g, '')
              .replace(/\s+/g, ' ')
              .trim() || '未命名章节',
            page,
            depth,
            children: item.items?.length ? await build(item.items, depth + 1) : []
          })
        }
        return result
      }
      return build(raw)
    },

    attachView(view: PdfView) {
      this.view = markRaw(view)
      this.zoom = (view as any).zoom || 1
    },

    detachView() {
      this.view = null
    },

    setPage(page: number, end?: number) {
      const max = this.pageCount || 1
      const next = Math.max(1, Math.min(max, page))
      this.page = next
      this.pageEnd = end && end > next && end <= max ? end : 0
      const doc = this.doc
      if (doc) {
        if (this.pageSaveTimer) window.clearTimeout(this.pageSaveTimer)
        this.pageSaveTimer = window.setTimeout(() => {
          useLibraryStore().updateProgress(doc.id, this.pageEnd || this.page, this.pageCount)
        }, 900)
      }
    },

    jumpTo(page: number, opts?: { flash?: { page: number; rects: any[] } }) {
      this.setPage(page)
      if (!this.view) return
      this.view.jumpToPage(page)
      if (opts?.flash) {
        window.setTimeout(() => this.view?.flash(opts.flash!.page, opts.flash!.rects), 220)
      }
    },

    goRelative(delta: number) {
      const spread = useLibraryStore().settings.spread
      const step = spread ? 2 : 1
      let target = this.page + delta * step
      if (spread && target > 1 && target % 2 === 1) target -= 1
      this.jumpTo(Math.max(1, Math.min(this.pageCount || 1, target)))
    },

    setZoom(value: number) {
      this.zoom = Math.max(0.35, Math.min(4.5, value))
      this.view?.setZoom(this.zoom)
    },

    zoomBy(factor: number) {
      this.view?.zoomBy(factor)
    },

    setFit(mode: 'width' | 'page') {
      this.view?.setFit(mode)
    },

    setMode(mode: 'pan' | 'draw') {
      this.mode = mode
      this.view?.setMode(mode)
    },

    toggleDrawMode() {
      this.setMode(this.mode === 'draw' ? 'pan' : 'draw')
    },

    setDrawStyle(type: AnnotationType, color?: string) {
      this.drawType = type
      if (color) this.drawColor = color
      else {
        const colors: Record<AnnotationType, string> = {
          highlight: '#f2c14e',
          underline: '#5aa9f7',
          emphasis: '#ef6f6f',
          note: '#b28cff'
        }
        this.drawColor = colors[type]
      }
      this.view?.setDrawStyle(this.drawType, this.drawColor)
    },

    select(id: string | null) {
      this.selectedId = id
      this.view?.setSelected(id)
      if (id) this.panel = 'notes'
    },

    async search(query: string) {
      const pdf = this.pdf
      const doc = this.doc
      if (!pdf || !doc) return
      const token = (this.searchToken += 1)
      this.searchQuery = query
      this.searchResults = []
      this.scannedPages = 0
      if (!query.trim()) {
        this.searching = false
        return
      }
      this.searching = true
      const needle = query.trim().toLowerCase()
      const total = pdf.numPages
      let index = 0
      for (let p = 1; p <= total; p += 1) {
        if (token !== this.searchToken) return
        try {
          const page = await pdf.getPage(p)
          const lines = await getPageLines(page, `${doc.path}:${p}`)
          for (const line of lines) {
            const text = line.text
            const hitIndex = text.toLowerCase().indexOf(needle)
            if (hitIndex >= 0) {
              index += 1
              this.searchResults.push({
                page: p,
                index,
                rects: [line.rect],
                snippet:
                  (hitIndex > 24 ? '…' : '') +
                  text.slice(Math.max(0, hitIndex - 24), hitIndex + needle.length + 40).trim()
              })
            }
          }
        } catch {
          /* 跳过无法提取文字的页面 */
        }
        this.scannedPages = p
        if (this.searchResults.length >= 200) break
        if (p % 4 === 0) await new Promise((r) => setTimeout(r, 0))
      }
      if (token === this.searchToken) this.searching = false
    },

    /** 滚动停止后记录页内位置与缩放，重新打开时还原 */
    scheduleViewSave() {
      if (!this.view || !this.docId) return
      if (this.viewSaveTimer) window.clearTimeout(this.viewSaveTimer)
      this.viewSaveTimer = window.setTimeout(() => {
        this.viewSaveTimer = 0
        this.persistView()
      }, 700)
    },

    persistView() {
      const doc = this.doc
      const view = this.view
      if (!doc || !view) return
      if (this.viewSaveTimer) {
        window.clearTimeout(this.viewSaveTimer)
        this.viewSaveTimer = 0
      }
      const state = view.getViewProgress()
      useLibraryStore().updateProgress(doc.id, state.page, this.pageCount, {
        offset: state.offset,
        zoom: state.zoom
      })
      this.page = state.page
    },

    async close() {
      this.persistView()
      this.searchToken += 1
      this.searching = false
      this.view = null
      const pdf = this.pdf
      this.pdf = null
      this.docId = ''
      this.page = 1
      this.pageEnd = 0
      this.pageCount = 0
      this.outline = []
      this.searchResults = []
      this.selectedId = null
      if (pdf) {
        try {
          await pdf.destroy()
        } catch {}
      }
    }
  }
})