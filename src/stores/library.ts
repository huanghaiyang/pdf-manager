import { defineStore } from 'pinia'
import type { PdfDoc, Rect, ScannedFile, Source } from '../types'
import { api, uid } from '../api'

interface LibraryFilters {
  activeSourceId: string | null
  query: string
  filter: 'all' | 'reading' | 'unread' | 'favorite' | 'annotated'
  groupMode: 'none' | 'folder'
}

function makeDoc(source: Source | { id: string }, file: ScannedFile): PdfDoc {
  return {
    id: uid('doc'),
    sourceId: source.id,
    path: file.path,
    name: file.name,
    file: file.file,
    rel: file.rel,
    group: file.group || '',
    size: file.size,
    mtime: file.mtime,
    pageCount: 0,
    favorite: false,
    tags: [],
    progress: null,
    lastOpenedAt: null,
    addedAt: Date.now(),
    annotations: []
  }
}

export const useLibraryStore = defineStore('library', {
  state: () => ({
    loaded: false,
    loading: false,
    saving: false,
    error: '',
    sources: [] as Source[],
    documents: [] as PdfDoc[],
    settings: {
      theme: 'dark' as 'dark' | 'light',
      paper: 'paper' as 'paper' | 'sepia' | 'night',
      view: 'grid' as 'grid' | 'list',
      sort: 'recent' as 'recent' | 'name' | 'added' | 'progress',
      fitMode: 'width' as 'width' | 'page',
      pageGap: 16,
      spread: false
    },
    filters: {
      activeSourceId: null,
      query: '',
      filter: 'all',
      groupMode: 'none'
    } as LibraryFilters,
    lastScanSummary: '' as string,
    saveTimer: 0 as number
  }),

  getters: {
    docById: (state) => (id: string) => state.documents.find((d) => d.id === id),
    activeSource(state): Source | null {
      return state.sources.find((s) => s.id === state.filters.activeSourceId) || null
    },
    scopedDocs(state): PdfDoc[] {
      if (!state.filters.activeSourceId) return state.documents
      return state.documents.filter((d) => d.sourceId === state.filters.activeSourceId)
    },
    filteredDocs(): PdfDoc[] {
      const q = this.filters.query.trim().toLowerCase()
      let list = this.scopedDocs
      if (q) {
        list = list.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.rel.toLowerCase().includes(q) ||
            d.group.toLowerCase().includes(q) ||
            d.tags.some((t) => t.toLowerCase().includes(q))
        )
      }
      if (this.filters.filter === 'reading') {
        list = list.filter((d) => d.progress && d.progress.percent > 0.005 && d.progress.percent < 0.995)
      } else if (this.filters.filter === 'unread') {
        list = list.filter((d) => !d.progress || d.progress.percent < 0.005)
      } else if (this.filters.filter === 'favorite') {
        list = list.filter((d) => d.favorite)
      } else if (this.filters.filter === 'annotated') {
        list = list.filter((d) => d.annotations.length > 0)
      }
      const sort = this.settings.sort
      const arr = [...list]
      if (sort === 'name') arr.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
      else if (sort === 'added') arr.sort((a, b) => b.addedAt - a.addedAt)
      else if (sort === 'progress') arr.sort((a, b) => (b.progress?.percent || 0) - (a.progress?.percent || 0))
      else
        arr.sort(
          (a, b) =>
            (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || b.addedAt - a.addedAt
        )
      return arr
    },
    groupedDocs(): Array<{ key: string; docs: PdfDoc[] }> {
      const list = this.filteredDocs
      if (this.filters.groupMode !== 'folder') {
        return [{ key: '', docs: list }]
      }
      const map = new Map<string, PdfDoc[]>()
      for (const doc of list) {
        const key = doc.group || '根目录'
        const arr = map.get(key) || []
        arr.push(doc)
        map.set(key, arr)
      }
      return Array.from(map.entries())
        .sort((a, b) => a[0].localeCompare(b[0], 'zh-Hans-CN'))
        .map(([key, docs]) => ({ key, docs }))
    },
    stats(state) {
      const annotations = state.documents.reduce((n, d) => n + d.annotations.length, 0)
      const reading = state.documents.filter(
        (d) => d.progress && d.progress.percent > 0.005 && d.progress.percent < 0.995
      ).length
      const finished = state.documents.filter((d) => d.progress && d.progress.percent >= 0.995).length
      const size = state.documents.reduce((n, d) => n + d.size, 0)
      return {
        docs: state.documents.length,
        sources: state.sources.length,
        annotations,
        reading,
        finished,
        size
      }
    },
    totalAnnotations() {
      return this.stats.annotations
    }
  },

  actions: {
    async init() {
      if (this.loaded || this.loading) return
      this.loading = true
      try {
        const data = await api.library()
        this.sources = data.sources || []
        this.documents = (data.documents || []).map((d) => ({
          ...d,
          annotations: d.annotations || [],
          tags: d.tags || []
        }))
        this.settings = { ...this.settings, ...(data.settings || {}) }
        this.loaded = true
        if (this.sources.length && !this.filters.activeSourceId) {
          this.filters.activeSourceId = this.sources[0].id
        }
      } catch (err: any) {
        this.error = err.message || '书库加载失败'
      } finally {
        this.loading = false
      }
    },

    scheduleSave() {
      if (this.saveTimer) window.clearTimeout(this.saveTimer)
      this.saving = true
      this.saveTimer = window.setTimeout(() => this.flush(), 550)
    },

    async flush() {
      if (!this.loaded) return
      this.saving = true
      try {
        await api.saveLibrary({
          version: 1,
          sources: this.sources,
          documents: this.documents,
          settings: this.settings,
          updatedAt: Date.now()
        })
      } catch (err) {
        console.warn('[library] 保存失败', err)
      } finally {
        this.saving = false
      }
    },

    async pickFolder(initialDir?: string) {
      return api.pickFolder(initialDir)
    },

    async importFolder(folderPath: string) {
      const scan = await api.scan(folderPath)
      let source = this.sources.find(
        (s) => s.path.toLowerCase() === scan.path.toLowerCase()
      )
      if (!source) {
        source = {
          id: uid('src'),
          path: scan.path,
          name: scan.name,
          addedAt: Date.now(),
          lastScanAt: Date.now(),
          docCount: 0
        }
        this.sources.push(source)
      }
      source.lastScanAt = Date.now()
      source.name = scan.name || source.name

      const existing = new Map<string, PdfDoc>(
        this.documents.filter((d) => d.sourceId === source!.id).map((d) => [d.path.toLowerCase(), d])
      )
      const nextDocs: PdfDoc[] = []
      let added = 0
      for (const file of scan.files) {
        const hit = existing.get(file.path.toLowerCase())
        if (hit) {
          hit.size = file.size
          hit.mtime = file.mtime
          hit.rel = file.rel
          hit.group = file.group
          nextDocs.push(hit)
        } else {
          nextDocs.push(makeDoc(source, file))
          added += 1
        }
      }
      const keptPaths = new Set(nextDocs.map((d) => d.path.toLowerCase()))
      const removed = this.documents.filter(
        (d) => d.sourceId === source!.id && !keptPaths.has(d.path.toLowerCase())
      ).length

      this.documents = [
        ...this.documents.filter((d) => d.sourceId !== source!.id),
        ...nextDocs
      ]
      source.docCount = nextDocs.length
      this.filters.activeSourceId = source.id
      this.lastScanSummary = `扫描到 ${scan.total} 个 PDF，新增 ${added} 本${
        removed ? `，移除 ${removed} 本已删除文件` : ''
      }`
      this.scheduleSave()
      return { scan, added, removed }
    },

    async rescan(sourceId: string) {
      const source = this.sources.find((s) => s.id === sourceId)
      if (!source) return null
      return this.importFolder(source.path)
    },

    removeSource(sourceId: string) {
      this.sources = this.sources.filter((s) => s.id !== sourceId)
      this.documents = this.documents.filter((d) => d.sourceId !== sourceId)
      if (this.filters.activeSourceId === sourceId) {
        this.filters.activeSourceId = this.sources[0]?.id || null
      }
      this.scheduleSave()
    },

    toggleFavorite(docId: string) {
      const doc = this.docById(docId)
      if (!doc) return
      doc.favorite = !doc.favorite
      this.scheduleSave()
    },

    touch(doc: PdfDoc) {
      doc.lastOpenedAt = Date.now()
      this.scheduleSave()
    },

    updateProgress(
      docId: string,
      page: number,
      pageCount: number,
      extra?: { offset?: number; zoom?: number }
    ) {
      const doc = this.docById(docId)
      if (!doc) return
      doc.pageCount = pageCount || doc.pageCount
      const percent = pageCount ? Math.min(1, page / pageCount) : 0
      const prev = doc.progress
      const offset = extra?.offset !== undefined ? extra.offset : prev?.offset
      const zoom = extra?.zoom !== undefined ? extra.zoom : prev?.zoom
      doc.progress = {
        page,
        percent,
        updatedAt: Date.now(),
        ...(offset !== undefined ? { offset } : {}),
        ...(zoom !== undefined ? { zoom } : {})
      }
      doc.lastOpenedAt = Date.now()
      this.scheduleSave()
    },

    addAnnotation(docId: string, payload: Omit<import('../types').Annotation, 'id' | 'createdAt' | 'updatedAt'>) {
      const doc = this.docById(docId)
      if (!doc) return null
      const now = Date.now()
      const annotation = { ...payload, id: uid('ann'), createdAt: now, updatedAt: now }
      doc.annotations.push(annotation)
      this.scheduleSave()
      return annotation
    },

    updateAnnotation(docId: string, id: string, patch: Partial<import('../types').Annotation>) {
      const doc = this.docById(docId)
      if (!doc) return
      const target = doc.annotations.find((a) => a.id === id)
      if (!target) return
      Object.assign(target, patch, { updatedAt: Date.now() })
      this.scheduleSave()
    },

    removeAnnotation(docId: string, id: string) {
      const doc = this.docById(docId)
      if (!doc) return
      doc.annotations = doc.annotations.filter((a) => a.id !== id)
      this.scheduleSave()
    },

    setSetting<K extends keyof import('../types').Settings>(
      key: K,
      value: import('../types').Settings[K]
    ) {
      this.settings[key] = value as any
      this.scheduleSave()
    },

    setFilter(filter: LibraryFilters['filter']) {
      this.filters.filter = filter
    },

    toggleTheme() {
      this.settings.theme = this.settings.theme === 'dark' ? 'light' : 'dark'
      this.scheduleSave()
    },

    revealDoc(doc: PdfDoc) {
      api.reveal(doc.path).catch(() => {})
    },

    rectsOf(doc: PdfDoc | null, page: number): Rect[] {
      if (!doc) return []
      return doc.annotations.filter((a) => a.page === page).map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }))
    }
  }
})