import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture
} from 'pixi.js'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Annotation, AnnotationType, PaperMode, Rect } from '../types'
import { getPageLines, snapSelection } from '../pdf/textLayout'

export interface ScreenRect {
  x: number
  y: number
  w: number
  h: number
}

export interface CreateSelection {
  page: number
  rect: Rect
  rects?: Rect[]
  quote?: string
  screen: ScreenRect
}

export interface TextSelection {
  page: number
  rect: Rect
  rects?: Rect[]
  quote: string
  screen: ScreenRect
}

export interface PdfViewOptions {
  gap: number
  paper: PaperMode
  zoom: number
  spread: boolean
  docKey: string
  callbacks: {
    onPageChange: (page: number, second?: number) => void
    onCreate: (payload: CreateSelection) => void
    onSelect: (id: string | null, screenRect?: ScreenRect) => void
    onTextSelect: (payload: TextSelection | null) => void
    onZoom: (zoom: number) => void
    onScroll: (ratio: number) => void
    onStatus: (status: { rendering: number }) => void
  }
}

interface PageSlot {
  index: number
  pageW: number
  pageH: number
  baseW: number
  baseH: number
  x: number
  y: number
  paper: Container
  paperBg: Graphics
  shadow: Graphics
  label: Text
  sprite: Sprite | null
  texture: Texture | null
  ann: Graphics
  page: any
  rendering: boolean
  renderedZoom: number
}

const PAD_TOP = 18
const MARGIN = 28
const SPREAD_GAP = 14

export class PdfView {
  private app!: Application
  private host: HTMLElement
  private pdf: PDFDocumentProxy
  private options: PdfViewOptions

  private world!: Container
  private paperRoot!: Container
  private annRoot!: Container
  private previewGfx!: Graphics
  private flashGfx!: Graphics

  private slots: PageSlot[] = []
  private zoom: number
  private targetScrollY = 0
  private scrollY = 0
  private panX = 0
  private dpr = 1
  private scaleBase = 1
  private maxBaseW = 0
  private contentH = 0
  private screenW = 0
  private screenH = 0
  private pdfW = 1
  private pdfH = 1
  private gap: number
  private paper: PaperMode
  private spread: boolean
  private maxRowH = 0

  private mode: 'pan' | 'draw' = 'pan'
  private drawType: AnnotationType = 'highlight'
  private drawColor = '#f2c14e'
  private annotations: Annotation[] = []
  private byPage = new Map<number, Annotation[]>()
  private selectedId: string | null = null
  private currentPage = 1

  private dragging = false
  private dragStart = { x: 0, y: 0 }
  private dragLast = { x: 0, y: 0 }
  private dragMoved = 0
  private drawState: { page: number; x0: number; y0: number; x1: number; y1: number } | null = null
  private selectState: { page: number; x0: number; y0: number; x1: number; y1: number } | null = null
  private textSelection: { page: number; rect: Rect; rects?: Rect[] } | null = null
  private lastRatio = -1
  private renderCount = 0
  private lastCheck = 0
  private resizeTimer: number | null = null
  private ro: ResizeObserver | null = null
  private disposed = false
  private flashTimer = 0

  constructor(host: HTMLElement, pdf: PDFDocumentProxy, options: PdfViewOptions) {
    this.host = host
    this.pdf = pdf
    this.options = options
    this.zoom = options.zoom || 1
    this.gap = options.gap
    this.paper = options.paper
    this.spread = !!options.spread
  }

  async init() {
    this.app = new Application()
    await this.app.init({
      resizeTo: this.host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
      powerPreference: 'high-performance'
    })
    if (this.disposed) {
      this.app.destroy(true)
      return
    }
    this.dpr = this.app.renderer.resolution
    this.app.canvas.style.display = 'block'
    this.app.canvas.style.width = '100%'
    this.app.canvas.style.height = '100%'
    this.app.canvas.style.touchAction = 'none'
    this.host.appendChild(this.app.canvas)

    this.world = new Container()
    this.paperRoot = new Container()
    this.annRoot = new Container()
    this.world.addChild(this.paperRoot, this.annRoot)
    this.app.stage.addChild(this.world)

    const firstPage = await this.pdf.getPage(1)
    const vp = firstPage.getViewport({ scale: 1 })
    this.pdfW = vp.width
    this.pdfH = vp.height
    this.slots = Array.from({ length: this.pdf.numPages }, (_, i) => this.createSlot(i + 1))

    this.previewGfx = new Graphics()
    this.flashGfx = new Graphics()
    this.annRoot.addChild(this.flashGfx, this.previewGfx)

    this.screenW = this.host.clientWidth
    this.screenH = this.host.clientHeight
    this.measureBase()
    this.layout()
    this.targetScrollY = this.scrollY = 0
    this.applyTransform()

    this.bindEvents()
    this.app.ticker.add(this.tick)
    this.updateVisible(true)
    this.emitPage()
  }

  /* ---------------- 构建页面 ---------------- */

  private createSlot(index: number): PageSlot {
    const paper = new Container()
    const shadow = new Graphics()
    const paperBg = new Graphics()
    const label = new Text({
      text: String(index),
      style: {
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: 13,
        fill: 0x8b8f9a
      }
    })
    label.anchor.set(0.5, 0)
    const ann = new Graphics()
    paper.addChild(shadow, paperBg, label)
    this.paperRoot.addChild(paper)
    this.annRoot.addChild(ann)
    const slot: PageSlot = {
      index,
      pageW: this.pdfW,
      pageH: this.pdfH,
      baseW: 0,
      baseH: 0,
      x: 0,
      y: 0,
      paper,
      paperBg,
      shadow,
      label,
      sprite: null,
      texture: null,
      ann,
      page: null,
      rendering: false,
      renderedZoom: 0
    }
    return slot
  }

  private measureBase() {
    const cells = this.spread ? 2 : 1
    const gapX = this.spread ? SPREAD_GAP : 0
    const available = Math.max(160, this.host.clientWidth - MARGIN * 2 - gapX)
    this.scaleBase = available / (this.pdfW * cells)
    for (const slot of this.slots) {
      slot.baseW = slot.pageW * this.scaleBase
      slot.baseH = slot.pageH * this.scaleBase
    }
    this.maxBaseW = this.slots.reduce((m, s) => Math.max(m, s.baseW), 0)
  }

  private layout() {
    if (this.spread) {
      this.layoutSpread()
      return
    }
    let y = 0
    for (const slot of this.slots) {
      slot.x = (this.maxBaseW - slot.baseW) / 2
      slot.y = y
      y += slot.baseH + this.gap
    }
    this.contentH = Math.max(0, y - this.gap)
    this.maxRowH = this.slots.reduce((m, s) => Math.max(m, s.baseH), 0)
    for (const slot of this.slots) {
      slot.paper.position.set(slot.x, slot.y)
      slot.ann.position.set(slot.x, slot.y)
      this.paintPaper(slot)
    }
  }

  /** 双页：第 1 页单独在右侧，其后 (2,3)(4,5)… 成对，末页落单按奇偶归位 */
  private layoutSpread() {
    const colW = this.maxBaseW
    const gapX = SPREAD_GAP
    let y = 0
    this.maxRowH = 0
    let i = 0
    while (i < this.slots.length) {
      const group =
        i === 0 && this.slots.length > 1 ? [this.slots[0]] : this.slots.slice(i, i + 2)
      i += group.length
      const rowH = group.reduce((m, s) => Math.max(m, s.baseH), 0)
      group.forEach((slot, idx) => {
        let col: number
        if (group.length === 2) col = idx
        else col = slot.index % 2 === 1 ? 1 : 0
        slot.x = col * (colW + gapX) + (colW - slot.baseW) / 2
        slot.y = y
        slot.paper.position.set(slot.x, slot.y)
        slot.ann.position.set(slot.x, slot.y)
        this.paintPaper(slot)
      })
      y += rowH + this.gap
      this.maxRowH = Math.max(this.maxRowH, rowH)
    }
    this.contentH = Math.max(0, y - this.gap)
  }

  private get layoutW() {
    return this.spread ? this.maxBaseW * 2 + SPREAD_GAP : this.maxBaseW
  }

  private paintPaper(slot: PageSlot) {
    const w = slot.baseW
    const h = slot.baseH
    slot.shadow.clear()
    slot.shadow
      .roundRect(3, 5, w, h, 4)
      .fill({ color: 0x000000, alpha: 0.2 })
      .roundRect(1, 2, w, h, 3)
      .fill({ color: 0x000000, alpha: 0.12 })
    slot.paperBg.clear()
    slot.paperBg.roundRect(0, 0, w, h, 3).fill({
      color: this.paper === 'night' ? 0x141821 : this.paper === 'sepia' ? 0xf1e5cc : 0xffffff
    })
    slot.label.style.fill = this.paper === 'night' ? 0x7d8595 : 0x8b8f9a
    slot.label.position.set(w / 2, h / 2 - 8)
  }

  /* ---------------- 变换 ---------------- */

  private applyTransform() {
    this.screenW = this.host.clientWidth
    this.screenH = this.host.clientHeight
    const contentW = this.layoutW * this.zoom
    const centerX = contentW <= this.screenW ? (this.screenW - contentW) / 2 : 0
    if (contentW <= this.screenW) this.panX = 0
    else this.panX = Math.max(this.screenW - contentW, Math.min(0, this.panX))

    this.world.scale.set(this.zoom)
    this.world.position.set(centerX + this.panX, PAD_TOP - this.scrollY)
  }

  private get maxScroll() {
    return Math.max(0, this.contentH * this.zoom + PAD_TOP * 2 - this.screenH)
  }

  private clampScroll(value: number) {
    return Math.max(0, Math.min(this.maxScroll, value))
  }

  private smoothScroll() {
    const diff = this.targetScrollY - this.scrollY
    if (Math.abs(diff) > 0.4) {
      this.scrollY += diff * 0.3
      this.applyTransform()
    } else if (this.scrollY !== this.targetScrollY) {
      this.scrollY = this.targetScrollY
      this.applyTransform()
    }
  }

  /* ---------------- 页面渲染 ---------------- */

  private tick = () => {
    if (this.disposed) return
    this.smoothScroll()
    const now = performance.now()
    if (now - this.lastCheck > 110) {
      this.lastCheck = now
      this.updateVisible()
      this.updateCurrentPage()
      if (this.flashTimer && now > this.flashTimer) {
        this.flashGfx.clear()
        this.flashTimer = 0
      }
    }
  }

  private updateVisible(force = false) {
    const top = (this.scrollY - PAD_TOP) / this.zoom - 300
    const bottom = top + this.screenH / this.zoom + 600
    for (const slot of this.slots) {
      const visible = slot.y + slot.baseH > top && slot.y < bottom
      if (visible && !slot.texture && !slot.rendering && this.renderCount < 3) {
        void this.renderPage(slot)
      }
      if (slot.texture && slot.renderedZoom && Math.abs(this.zoom / slot.renderedZoom - 1) > 0.32) {
        this.releaseSlot(slot)
        if (visible && this.renderCount < 3) void this.renderPage(slot)
      }
      if (!force && slot.texture && !visible) {
        if (Math.abs(slot.index - this.currentPage) > 3) this.releaseSlot(slot)
      }
    }
    this.options.callbacks.onStatus({ rendering: this.renderCount })
  }

  private async renderPage(slot: PageSlot) {
    if (slot.rendering || slot.texture || this.disposed) return
    if (this.renderCount >= 3) return
    slot.rendering = true
    this.renderCount += 1
    this.options.callbacks.onStatus({ rendering: this.renderCount })
    try {
      if (!slot.page) slot.page = await this.pdf.getPage(slot.index)
      const page = slot.page
      const vp1 = page.getViewport({ scale: 1 })
      if (Math.abs(vp1.height - slot.pageH) > 0.5 || Math.abs(vp1.width - slot.pageW) > 0.5) {
        slot.pageW = vp1.width
        slot.pageH = vp1.height
        slot.baseW = slot.pageW * this.scaleBase
        slot.baseH = slot.pageH * this.scaleBase
        this.maxBaseW = this.slots.reduce((m, s) => Math.max(m, s.baseW), 0)
        const anchor = this.viewportAnchor()
        this.layout()
        if (anchor) this.restoreAnchor(anchor)
      }

      const targetW = slot.baseW * this.zoom * this.dpr
      let scale = targetW / vp1.width
      scale = Math.min(scale, 2800 / vp1.width, 3900 / vp1.height)
      scale = Math.max(scale, 0.2)

      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.floor(viewport.width))
      canvas.height = Math.max(1, Math.floor(viewport.height))
      const ctx = canvas.getContext('2d', { alpha: false })!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const task = page.render({ canvasContext: ctx, viewport, background: '#ffffff' } as any)
      await task.promise
      this.applyPaperTint(ctx, canvas)
      if (this.disposed) {
        canvas.width = 0
        canvas.height = 0
        return
      }
      const texture = Texture.from(canvas)
      texture.source.style.scaleMode = 'linear'
      if (!slot.texture) {
        const sprite = new Sprite(texture)
        sprite.width = slot.baseW
        sprite.height = slot.baseH
        slot.paper.addChild(sprite)
        slot.sprite = sprite
        slot.texture = texture
        slot.label.visible = false
        slot.renderedZoom = this.zoom
      } else {
        texture.destroy(true)
      }
      this.drawAnnotationsFor(slot)
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.warn('[pdf-view] 页面渲染失败', slot.index, err?.message || err)
      }
    } finally {
      slot.rendering = false
      this.renderCount = Math.max(0, this.renderCount - 1)
      this.options.callbacks.onStatus({ rendering: this.renderCount })
    }
  }

  private releaseSlot(slot: PageSlot) {
    if (slot.sprite) {
      slot.sprite.destroy()
      slot.sprite = null
    }
    if (slot.texture) {
      slot.texture.destroy(true)
      slot.texture = null
    }
    slot.renderedZoom = 0
    if (slot.page && slot.rendering === false) {
      // 保留 page 代理以复用，pdf.js 内部按需缓存
    }
    slot.label.visible = true
  }

  /* ---------------- 批注绘制 ---------------- */

  setAnnotations(list: Annotation[]) {
    this.annotations = list || []
    this.byPage.clear()
    for (const a of this.annotations) {
      const arr = this.byPage.get(a.page) || []
      arr.push(a)
      this.byPage.set(a.page, arr)
    }
    this.drawAllAnnotations()
  }

  setSelected(id: string | null) {
    this.selectedId = id
    this.drawAllAnnotations()
  }

  private drawAllAnnotations() {
    for (const slot of this.slots) {
      if (!slot.texture && Math.abs(slot.index - this.currentPage) > 3) continue
      this.drawAnnotationsFor(slot)
    }
  }

  private drawAnnotationsFor(slot: PageSlot) {
    const g = slot.ann
    const W = slot.baseW
    const H = slot.baseH
    g.clear()
    const list = this.byPage.get(slot.index)
    if (!list) return
    for (const a of list) {
      const color = Number(`0x${a.color.replace('#', '')}`)
      const rects: Rect[] = a.rects && a.rects.length ? a.rects : [{ x: a.x, y: a.y, w: a.w, h: a.h }]
      const selected = a.id === this.selectedId
      for (const r of rects) {
        const x = r.x * W
        const y = r.y * H
        const w = Math.max(1, r.w * W)
        const h = Math.max(1, r.h * H)
        if (a.type === 'highlight') {
          g.roundRect(x, y, w, h, 1.5).fill({ color, alpha: 0.3 })
          g.rect(x, y + h - 1.2, w, 1.2).fill({ color, alpha: 0.55 })
        } else if (a.type === 'underline') {
          g.rect(x, y + h - 1.6, w, Math.max(1.4, W * 0.0022)).fill({ color, alpha: 0.95 })
          g.rect(x, y, w, h).fill({ color, alpha: 0.06 })
        } else if (a.type === 'emphasis') {
          g.roundRect(x, y, w, h, 2).fill({ color, alpha: 0.13 })
          g.roundRect(x, y, w, h, 2).stroke({ color, width: 1.1, alpha: 0.75 })
          g.rect(x, y, Math.max(2, W * 0.004), h).fill({ color, alpha: 0.95 })
        } else {
          g.roundRect(x, y, w, h, 4).fill({ color, alpha: 0.12 })
        }
      }
      if (a.note) {
        const cx = (a.x + a.w) * W
        const cy = a.y * H
        g.circle(cx, cy, 4.2).fill({ color: 0x14161d, alpha: 0.85 })
        g.circle(cx, cy, 3).fill({ color: 0xffd27a, alpha: 1 })
      }
      if (selected) {
        g.roundRect(a.x * W - 2, a.y * H - 2, a.w * W + 4, a.h * H + 4, 3).stroke({
          color: 0xffffff,
          width: 1.4,
          alpha: 0.9
        })
      }
    }
  }

  flash(page: number, rects: Rect[]) {
    this.flashGfx.clear()
    const slot = this.slots[page - 1]
    if (!slot) return
    for (const r of rects) {
      this.flashGfx
        .roundRect(slot.x + r.x * slot.baseW, slot.y + r.y * slot.baseH, r.w * slot.baseW, r.h * slot.baseH, 2)
        .fill({ color: 0x6ea8fe, alpha: 0.45 })
    }
    this.flashTimer = performance.now() + 1600
  }

  /* ---------------- 交互 ---------------- */

  private bindEvents() {
    const canvas = this.app.canvas
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('dblclick', this.onDblClick)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.ro = new ResizeObserver(() => {
      if (this.resizeTimer) window.clearTimeout(this.resizeTimer)
      this.resizeTimer = window.setTimeout(() => this.handleResize(), 130)
    })
    this.ro.observe(this.host)
    this.updateCursor()
  }

  private onDblClick = (e: MouseEvent) => {
    if (this.mode !== 'pan') return
    const rect = this.app.canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    this.setZoom(this.zoom > 1.2 ? 1 : 2, { x, y })
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? this.screenH : 1
    if (e.ctrlKey || e.metaKey) {
      const rect = this.app.canvas.getBoundingClientRect()
      this.setZoom(this.zoom * Math.exp(-e.deltaY * unit * 0.0022), {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      })
      return
    }
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      this.panX -= (e.deltaX || e.deltaY) * unit
      this.applyTransform()
      return
    }
    this.targetScrollY = this.clampScroll(this.targetScrollY + e.deltaY * unit)
  }

  private stagePoint(e: PointerEvent) {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  private toBase(p: { x: number; y: number }) {
    return {
      x: (p.x - this.world.x) / this.zoom,
      y: (p.y - this.world.y) / this.zoom
    }
  }

  private pageAt(base: { x: number; y: number }) {
    for (const slot of this.slots) {
      if (base.y < slot.y || base.y > slot.y + slot.baseH) continue
      if (!this.spread) return slot
      if (base.x >= slot.x && base.x <= slot.x + slot.baseW) return slot
    }
    return null
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button === 2) return
    const stage = this.stagePoint(e)
    const base = this.toBase(stage)
    this.dragStart = stage
    this.dragLast = stage
    this.dragMoved = 0
    this.dragging = true
    this.app.canvas.setPointerCapture?.(e.pointerId)

    if (e.button === 1 || (this.mode === 'pan' && e.shiftKey)) {
      this.dragMoved = 0
      this.dragStart = stage
      this.updateCursor(true)
      return
    }

    if (this.mode === 'pan') {
      const slot = this.pageAt(base)
      if (!slot) {
        this.updateCursor(true)
        return
      }
      this.clearTextSelection()
      const nx = (base.x - slot.x) / slot.baseW
      const ny = (base.y - slot.y) / slot.baseH
      this.selectState = {
        page: slot.index,
        x0: Math.max(0, Math.min(1, nx)),
        y0: Math.max(0, Math.min(1, ny)),
        x1: Math.max(0, Math.min(1, nx)),
        y1: Math.max(0, Math.min(1, ny))
      }
      this.renderPreview()
      return
    }

    const slot = this.pageAt(base)
    if (!slot) return
    const nx = (base.x - slot.x) / slot.baseW
    const ny = (base.y - slot.y) / slot.baseH
    this.drawState = {
      page: slot.index,
      x0: Math.max(0, Math.min(1, nx)),
      y0: Math.max(0, Math.min(1, ny)),
      x1: Math.max(0, Math.min(1, nx)),
      y1: Math.max(0, Math.min(1, ny))
    }
    this.renderPreview()
  }

  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging) return
    const stage = this.stagePoint(e)
    const dx = stage.x - this.dragLast.x
    const dy = stage.y - this.dragLast.y
    this.dragMoved += Math.abs(dx) + Math.abs(dy)
    this.dragLast = stage

    if (this.drawState || this.selectState) {
      const state = this.drawState || this.selectState
      const slot = this.slots[state!.page - 1]
      if (!slot) return
      const base = this.toBase(stage)
      const nx = Math.max(0, Math.min(1, (base.x - slot.x) / slot.baseW))
      const ny = Math.max(0, Math.min(1, (base.y - slot.y) / slot.baseH))
      state!.x1 = nx
      state!.y1 = ny
      this.renderPreview()
      return
    }

    if (this.dragMoved > 2) {
      this.targetScrollY = this.clampScroll(this.scrollY - dy)
      this.scrollY = this.clampScroll(this.scrollY - dy)
      if (this.layoutW * this.zoom > this.screenW) this.panX += dx
      this.applyTransform()
    }
  }

  private onPointerUp = async (e: PointerEvent) => {
    if (!this.dragging) return
    this.dragging = false
    this.updateCursor()
    try {
      this.app.canvas.releasePointerCapture?.(e.pointerId)
    } catch {}

    if (this.selectState) {
      const state = this.selectState
      this.selectState = null
      if (this.dragMoved < 5) {
        this.previewGfx.clear()
        const base = this.toBase(this.dragStart)
        const hit = this.hitAnnotation(base)
        if (hit) {
          this.options.callbacks.onSelect(hit.annotation.id, this.screenRect(hit.slot, hit.annotation))
        } else {
          this.options.callbacks.onSelect(null)
        }
        return
      }
      const rect: Rect = {
        x: Math.min(state.x0, state.x1),
        y: Math.min(state.y0, state.y1),
        w: Math.abs(state.x1 - state.x0),
        h: Math.abs(state.y1 - state.y0)
      }
      const slot = this.slots[state.page - 1]
      if (!slot || rect.w * slot.baseW < 6 || rect.h * slot.baseH < 4) {
        this.previewGfx.clear()
        return
      }
      await this.finishTextSelection(slot, rect)
      return
    }

    if (this.drawState) {
      const state = this.drawState
      this.drawState = null
      this.previewGfx.clear()
      const rect: Rect = {
        x: Math.min(state.x0, state.x1),
        y: Math.min(state.y0, state.y1),
        w: Math.abs(state.x1 - state.x0),
        h: Math.abs(state.y1 - state.y0)
      }
      const slot = this.slots[state.page - 1]
      if (!slot) return
      if (rect.w * slot.baseW < 6 || rect.h * slot.baseH < 4) {
        this.options.callbacks.onSelect(null)
        return
      }
      await this.finishSelection(slot, rect)
      return
    }

    if (this.dragMoved < 5) {
      const base = this.toBase(this.dragStart)
      const hit = this.hitAnnotation(base)
      if (hit) {
        this.options.callbacks.onSelect(
          hit.annotation.id,
          this.screenRect(hit.slot, hit.annotation)
        )
      } else {
        this.options.callbacks.onSelect(null)
      }
    }
  }

  private async finishSelection(slot: PageSlot, rect: Rect) {
    let finalRect = rect
    let rects: Rect[] | undefined
    let quote: string | undefined
    try {
      if (!slot.page) slot.page = await this.pdf.getPage(slot.index)
      const lines = await getPageLines(slot.page, `${this.options.docKey}:${slot.index}`)
      const snapped = snapSelection(lines, rect)
      if (snapped) {
        finalRect = snapped.bbox
        rects = snapped.rects
        quote = snapped.quote
      }
    } catch (err) {
      console.warn('[pdf-view] 文字吸附失败', err)
    }
    this.options.callbacks.onCreate({
      page: slot.index,
      rect: finalRect,
      rects,
      quote,
      screen: this.screenRect(slot, finalRect)
    })
  }

  private async finishTextSelection(slot: PageSlot, rect: Rect) {
    let finalRect = rect
    let rects: Rect[] | undefined
    let quote = ''
    try {
      if (!slot.page) slot.page = await this.pdf.getPage(slot.index)
      const lines = await getPageLines(slot.page, `${this.options.docKey}:${slot.index}`)
      const snapped = snapSelection(lines, rect)
      if (snapped) {
        finalRect = snapped.bbox
        rects = snapped.rects
        quote = snapped.quote
      }
    } catch (err) {
      console.warn('[pdf-view] 选区取字失败', err)
    }
    if (!quote.trim()) {
      this.previewGfx.clear()
      this.textSelection = null
      this.options.callbacks.onTextSelect(null)
      return
    }
    this.textSelection = { page: slot.index, rect: finalRect, rects }
    this.previewGfx.clear()
    this.paintTextSelection(slot, finalRect, rects)
    this.options.callbacks.onTextSelect({
      page: slot.index,
      rect: finalRect,
      rects,
      quote: quote.trim(),
      screen: this.screenRect(slot, finalRect)
    })
  }

  clearTextSelection(notify = true) {
    this.selectState = null
    this.textSelection = null
    this.previewGfx?.clear()
    if (notify) this.options.callbacks.onTextSelect(null)
  }

  screenRectFor(page: number, rect: Rect): ScreenRect | null {
    const slot = this.slots[page - 1]
    if (!slot) return null
    return this.screenRect(slot, rect)
  }

  private paintTextSelection(slot: PageSlot, rect: Rect, rects?: Rect[]) {
    const list = rects?.length ? rects : [rect]
    for (const r of list) {
      const px = slot.x + r.x * slot.baseW
      const py = slot.y + r.y * slot.baseH
      const pw = r.w * slot.baseW
      const ph = Math.max(2, r.h * slot.baseH)
      this.previewGfx.rect(px, py, pw, ph).fill({ color: 0xe2b263, alpha: 0.24 })
      this.previewGfx.rect(px, py, pw, ph).stroke({ color: 0xe2b263, width: 1, alpha: 0.55 })
    }
  }

  private renderPreview() {
    const state = this.drawState || this.selectState
    this.previewGfx.clear()
    if (!state) return
    const slot = this.slots[state.page - 1]
    if (!slot) return
    const x = Math.min(state.x0, state.x1)
    const y = Math.min(state.y0, state.y1)
    const w = Math.abs(state.x1 - state.x0)
    const h = Math.abs(state.y1 - state.y0)
    const color = this.selectState ? 0xe2b263 : Number(`0x${this.drawColor.replace('#', '')}`)
    const px = slot.x + x * slot.baseW
    const py = slot.y + y * slot.baseH
    const pw = w * slot.baseW
    const ph = h * slot.baseH
    this.previewGfx.rect(px, py, pw, ph).fill({ color, alpha: 0.22 })
    this.previewGfx.rect(px, py, pw, ph).stroke({ color, width: 1, alpha: 0.85 })
  }

  private hitAnnotation(base: { x: number; y: number }) {
    const slot = this.pageAt(base)
    if (!slot) return null
    const list = this.byPage.get(slot.index)
    if (!list) return null
    const nx = (base.x - slot.x) / slot.baseW
    const ny = (base.y - slot.y) / slot.baseH
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const a = list[i]
      if (nx >= a.x - 0.004 && nx <= a.x + a.w + 0.004 && ny >= a.y - 0.006 && ny <= a.y + a.h + 0.006) {
        return { annotation: a, slot }
      }
    }
    return null
  }

  /* ---------------- 坐标 / 对外 API ---------------- */

  screenRect(slot: PageSlot, rect: Rect): ScreenRect {
    return {
      x: this.world.x + (slot.x + rect.x * slot.baseW) * this.zoom,
      y: this.world.y + (slot.y + rect.y * slot.baseH) * this.zoom,
      w: rect.w * slot.baseW * this.zoom,
      h: rect.h * slot.baseH * this.zoom
    }
  }

  annotationScreenRect(annotation: Annotation): ScreenRect | null {
    const slot = this.slots[annotation.page - 1]
    if (!slot) return null
    return this.screenRect(slot, annotation)
  }

  private updateCurrentPage() {
    const centerBase = (this.scrollY + this.screenH / 2 - PAD_TOP) / this.zoom
    let slot = this.slots[0]
    for (const s of this.slots) {
      if (s.y <= centerBase) slot = s
      else break
    }
    const row = slot ? this.rowStartSlot(slot) : null
    const page = row ? row.index : 1
    if (page !== this.currentPage) {
      this.currentPage = page
      this.emitPage()
    }
    const ratio = this.maxScroll ? this.scrollY / this.maxScroll : 0
    if (Math.abs(ratio - this.lastRatio) > 0.0005) {
      this.lastRatio = ratio
      this.options.callbacks.onScroll(ratio)
    }
  }

  /** 双页模式下，右页归到同排的左页 */
  private rowStartSlot(slot: PageSlot): PageSlot {
    if (!this.spread || slot.index === 1) return slot
    if (slot.index % 2 === 1) {
      const left = this.slots[slot.index - 2]
      if (left && Math.abs(left.y - slot.y) < 0.5) return left
    }
    return slot
  }

  private emitPage() {
    let second: number | undefined
    if (this.spread) {
      const slot = this.slots[this.currentPage - 1]
      const next = this.slots[this.currentPage]
      if (slot && next && Math.abs(next.y - slot.y) < 0.5) second = next.index
    }
    this.options.callbacks.onPageChange(this.currentPage, second)
  }

  getCurrentPage() {
    return this.currentPage
  }

  jumpToPage(page: number, offsetRatio = 0) {
    const slot = this.slots[Math.max(0, Math.min(this.slots.length - 1, page - 1))]
    if (!slot) return
    const offset = Math.max(0, Math.min(1, offsetRatio)) * slot.baseH
    this.targetScrollY = this.clampScroll((slot.y + offset) * this.zoom)
    this.scrollY = this.targetScrollY
    this.applyTransform()
    this.updateVisible(true)
    this.currentPage = this.rowStartSlot(slot).index
    this.emitPage()
  }

  /** 当前阅读位置：页码、页内比例、缩放 */
  getViewProgress() {
    const slot = this.slots[this.currentPage - 1]
    const zoom = this.zoom
    if (!slot) return { page: this.currentPage, offset: 0, zoom }
    const topBase = (this.scrollY - PAD_TOP) / zoom
    const offset = Math.max(0, Math.min(1, (topBase - slot.y) / slot.baseH))
    return { page: this.currentPage, offset, zoom }
  }

  scrollToRatio(ratio: number) {
    this.targetScrollY = this.clampScroll(this.maxScroll * ratio)
  }

  setZoom(zoom: number, anchor?: { x: number; y: number }) {
    const next = Math.max(0.35, Math.min(4.5, zoom))
    if (Math.abs(next - this.zoom) < 0.0005) return
    const ax = anchor?.x ?? this.screenW / 2
    const ay = anchor?.y ?? this.screenH / 2
    const baseX = (ax - this.world.x) / this.zoom
    const baseY = (ay - this.world.y) / this.zoom
    this.zoom = next
    const contentW = this.layoutW * this.zoom
    const centerX = contentW <= this.screenW ? (this.screenW - contentW) / 2 : 0
    this.panX = ax - baseX * next - centerX
    this.scrollY = PAD_TOP - (ay - baseY * next)
    this.targetScrollY = this.clampScroll(this.scrollY)
    this.scrollY = this.targetScrollY
    this.applyTransform()
    this.options.callbacks.onZoom(this.zoom)
    this.updateVisible(true)
  }

  zoomBy(factor: number, anchor?: { x: number; y: number }) {
    this.setZoom(this.zoom * factor, anchor)
  }

  setFit(mode: 'width' | 'page') {
    const slot = this.slots[0]
    if (!slot) return
    const rowH = this.spread ? this.maxRowH || slot.baseH : slot.baseH
    const target =
      mode === 'width'
        ? 1
        : Math.min(1, (this.screenH - PAD_TOP * 2 - 8) / rowH)
    this.setZoom(target)
    if (mode === 'page') this.jumpToPage(this.currentPage)
  }

  setMode(mode: 'pan' | 'draw') {
    if (mode === 'draw') this.clearTextSelection()
    this.mode = mode
    this.updateCursor()
  }

  setDrawStyle(type: AnnotationType, color: string) {
    this.drawType = type
    this.drawColor = color
    this.renderPreview()
  }

  setPaper(mode: PaperMode) {
    if (this.paper === mode) return
    this.paper = mode
    for (const slot of this.slots) {
      if (!slot.rendering) this.releaseSlot(slot)
      this.paintPaper(slot)
    }
    this.updateVisible(true)
  }

  /** 在页面位图上做纸张色彩映射：夜间 = 反色，暖黄 = 叠暖色 */
  private applyPaperTint(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
    if (this.paper === 'paper') return
    ctx.save()
    if (this.paper === 'night') {
      ctx.globalCompositeOperation = 'difference'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.globalCompositeOperation = 'multiply'
      ctx.fillStyle = 'rgba(226, 232, 245, 0.92)'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    } else {
      ctx.globalCompositeOperation = 'multiply'
      ctx.fillStyle = '#f3e3c4'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.restore()
  }

  setSpread(on: boolean) {
    if (this.spread === on) return
    const page = this.currentPage
    this.spread = on
    this.zoom = 1
    this.panX = 0
    this.measureBase()
    this.layout()
    for (const slot of this.slots) this.releaseSlot(slot)
    this.updateVisible(true)
    this.jumpToPage(page)
    this.options.callbacks.onZoom(this.zoom)
  }

  setGap(gap: number) {
    this.gap = gap
    const anchor = this.viewportAnchor()
    this.layout()
    if (anchor) this.restoreAnchor(anchor)
  }

  private updateCursor(dragging = false) {
    const canvas = this.app?.canvas
    if (!canvas) return
    if (dragging) canvas.style.cursor = 'grabbing'
    else if (this.mode === 'draw') canvas.style.cursor = 'crosshair'
    else canvas.style.cursor = 'text'
  }

  private handleResize() {
    if (this.disposed) return
    const anchor = this.viewportAnchor()
    this.screenW = this.host.clientWidth
    this.screenH = this.host.clientHeight
    if (this.app && this.screenW > 0 && this.screenH > 0) {
      this.app.renderer.resize(this.screenW, this.screenH)
      this.app.canvas.style.width = '100%'
      this.app.canvas.style.height = '100%'
    }
    this.measureBase()
    this.layout()
    if (anchor) this.restoreAnchor(anchor)
    for (const slot of this.slots) this.releaseSlot(slot)
    this.updateVisible(true)
  }

  private viewportAnchor() {
    if (!this.slots.length) return null
    const baseY = (this.scrollY - PAD_TOP) / this.zoom
    const center = baseY + this.screenH / (2 * this.zoom)
    let slot = this.slots[0]
    for (const s of this.slots) {
      if (s.y <= center) slot = s
      else break
    }
    return { page: slot.index, ratio: (center - slot.y) / slot.baseH }
  }

  private restoreAnchor(anchor: { page: number; ratio: number }) {
    const slot = this.slots[anchor.page - 1]
    if (!slot) return
    const targetBaseY = slot.y + anchor.ratio * slot.baseH - this.screenH / (2 * this.zoom)
    this.targetScrollY = this.clampScroll(targetBaseY * this.zoom)
    this.scrollY = this.targetScrollY
    this.applyTransform()
  }

  destroy() {
    this.disposed = true
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    this.ro?.disconnect()
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer)
    for (const slot of this.slots) {
      try {
        this.releaseSlot(slot)
      } catch {}
    }
    if (this.app) {
      this.app.ticker.remove(this.tick)
      this.app.destroy(true, { children: true })
    }
    this.slots = []
    if (this.previewGfx) this.previewGfx.destroy()
    if (this.flashGfx) this.flashGfx.destroy()
  }
}