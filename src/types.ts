export type AnnotationType = 'highlight' | 'underline' | 'emphasis' | 'note'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Annotation extends Rect {
  id: string
  page: number
  type: AnnotationType
  color: string
  /** 多行吸附时的逐行矩形（归一化坐标） */
  rects?: Rect[]
  /** 划线对应的原文 */
  quote?: string
  note?: string
  createdAt: number
  updatedAt: number
}

export interface DocProgress {
  page: number
  percent: number
  /** 页内滚动位置 0–1，用于精确还原 */
  offset?: number
  /** 上次阅读缩放 */
  zoom?: number
  updatedAt: number
}

export interface PdfDoc {
  id: string
  sourceId: string
  path: string
  name: string
  file: string
  rel: string
  group: string
  size: number
  mtime: number
  pageCount: number
  favorite: boolean
  tags: string[]
  progress: DocProgress | null
  lastOpenedAt: number | null
  addedAt: number
  annotations: Annotation[]
}

export interface Source {
  id: string
  path: string
  name: string
  addedAt: number
  lastScanAt: number
  docCount: number
}

export type PaperMode = 'paper' | 'sepia' | 'night'

export interface Settings {
  theme: 'dark' | 'light'
  paper: PaperMode
  view: 'grid' | 'list'
  sort: 'recent' | 'name' | 'added' | 'progress'
  fitMode: 'width' | 'page'
  pageGap: number
  /** 双页对开 */
  spread: boolean
}

export interface LibraryState {
  version: number
  sources: Source[]
  documents: PdfDoc[]
  settings: Settings
  updatedAt: number
}

export interface ScannedFile {
  path: string
  name: string
  file: string
  rel: string
  group: string
  size: number
  mtime: number
}

export interface ScanResult {
  path: string
  name: string
  files: ScannedFile[]
  dirCount: number
  truncated: boolean
  total: number
}

export interface SearchHit {
  page: number
  snippet: string
  rects: Rect[]
  index: number
}

export interface OutlineNode {
  title: string
  page: number | null
  children: OutlineNode[]
  depth: number
}