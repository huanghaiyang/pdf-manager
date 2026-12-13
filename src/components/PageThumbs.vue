<template>
  <div ref="root" class="thumbs">
    <button
      v-for="page in pages"
      :key="page"
      class="thumb"
      :class="{ active: isActive(page) }"
      :data-page="page"
      :title="`跳到第 ${page} 页`"
      @click="go(page)"
    >
      <canvas :ref="(el) => bindCanvas(page, el as HTMLCanvasElement | null)" />
      <span class="thumb-no">{{ page }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useReaderStore } from '../stores/reader'

const reader = useReaderStore()
const root = ref<HTMLElement | null>(null)

const THUMB_W = 118
const cache = new Map<string, Map<number, string>>()
const canvases = new Map<number, HTMLCanvasElement>()
const rendered = new Set<number>()
const queued = new Set<number>()
const queue: number[] = []
let rendering = false
let io: IntersectionObserver | null = null

const pages = computed(() => {
  const n = reader.pdf?.numPages || 0
  return Array.from({ length: n }, (_, i) => i + 1)
})

const isActive = (page: number) => {
  const end = reader.pageEnd || reader.page
  return page >= Math.min(reader.page, end) && page <= Math.max(reader.page, end)
}

function bindCanvas(page: number, el: HTMLCanvasElement | null) {
  if (!el) {
    canvases.delete(page)
    return
  }
  canvases.set(page, el)
  if (io) io.observe(el)
  const cached = cache.get(reader.docId || '')?.get(page)
  if (cached) drawCached(el, cached)
}

function drawCached(canvas: HTMLCanvasElement, url: string) {
  const img = new Image()
  img.onload = () => {
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d')?.drawImage(img, 0, 0)
  }
  img.src = url
}

function enqueue(page: number) {
  if (queued.has(page)) return
  const key = reader.docId || ''
  if (cache.get(key)?.has(page)) return
  if (rendered.has(page)) return
  queued.add(page)
  queue.push(page)
  void pump()
}

async function pump() {
  if (rendering) return
  rendering = true
  while (queue.length) {
    const page = queue.shift()!
    try {
      await renderPage(page)
    } catch {
      /* 缩略图失败不打断阅读 */
    } finally {
      queued.delete(page)
    }
  }
  rendering = false
}

async function renderPage(pageNo: number) {
  const pdf = reader.pdf
  const docId = reader.docId
  const canvas = canvases.get(pageNo)
  if (!pdf || !docId || !canvas) return
  const page = await pdf.getPage(pageNo)
  const base = page.getViewport({ scale: 1 })
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const scale = (THUMB_W * dpr) / base.width
  const vp = page.getViewport({ scale })
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport: vp }).promise
  if (reader.docId !== docId) return
  rendered.add(pageNo)
  const url = canvas.toDataURL('image/jpeg', 0.68)
  let bucket = cache.get(docId)
  if (!bucket) {
    bucket = new Map()
    cache.set(docId, bucket)
  }
  bucket.set(pageNo, url)
  if (cache.size > 4) {
    const oldest = cache.keys().next().value
    if (oldest && oldest !== docId) cache.delete(oldest)
  }
}

function go(page: number) {
  reader.jumpTo(page)
}

function rebuild() {
  io?.disconnect()
  canvases.clear()
  rendered.clear()
  queued.clear()
  queue.length = 0
  nextTick(() => {
    if (!root.value) return
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const page = Number((entry.target.parentElement as HTMLElement)?.dataset.page)
          if (page) enqueue(page)
        }
      },
      { root: null, rootMargin: '260px 0px', threshold: 0.01 }
    )
    root.value.querySelectorAll('canvas').forEach((el) => io?.observe(el))
    scrollToCurrent('auto')
  })
}

function scrollToCurrent(behavior: ScrollBehavior = 'smooth') {
  if (!root.value) return
  const target = root.value.querySelector<HTMLElement>(`.thumb[data-page="${reader.page}"]`)
  target?.scrollIntoView({ block: 'nearest', behavior })
}

watch(
  () => [reader.docId, pages.value.length],
  () => rebuild(),
  { immediate: true }
)

watch(
  () => reader.page,
  () => {
    if (reader.panel === 'thumbs') scrollToCurrent()
  }
)

onBeforeUnmount(() => {
  io?.disconnect()
  queue.length = 0
  queued.clear()
})
</script>