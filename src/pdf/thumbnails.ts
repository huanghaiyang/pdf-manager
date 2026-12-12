import { loadPdf } from './pdfjs'
import { pdfUrl } from '../api'

const cache = new Map<string, string>()
const inflight = new Map<string, Promise<string>>()
const queue: Array<() => void> = []
let active = 0
const MAX_CONCURRENT = 3

function pump() {
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift()!
    active += 1
    job()
  }
}

/** 服务端封面地址：v 用文件修改时间，文件变了 URL 跟着变，缓存自动失效 */
function coverUrl(filePath: string, version?: number) {
  const params = new URLSearchParams({ path: filePath })
  if (version) params.set('v', String(Math.round(version)))
  return `/api/cover?${params.toString()}`
}

async function fetchCachedCover(filePath: string, version?: number): Promise<string | null> {
  try {
    const res = await fetch(coverUrl(filePath, version), { cache: 'force-cache' })
    if (!res.ok) return null
    const blob = await res.blob()
    if (!blob.size) return null
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}

async function uploadCover(filePath: string, dataUrl: string) {
  try {
    await fetch('/api/cover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath, data: dataUrl })
    })
  } catch {
    /* 缓存失败不影响阅读 */
  }
}

async function toObjectUrl(dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob()
  return URL.createObjectURL(blob)
}

async function renderThumb(filePath: string): Promise<string> {
  const task = loadPdf(pdfUrl(filePath), {
    disableAutoFetch: true,
    rangeChunkSize: 131072
  })
  const doc = await task.promise
  try {
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(320 / base.width, 2)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, background: '#ffffff' } as any).promise
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
    void uploadCover(filePath, dataUrl)
    return dataUrl
  } finally {
    doc.destroy().catch(() => {})
  }
}

export function getThumb(filePath: string) {
  return cache.get(filePath)
}

export function loadThumb(filePath: string, version?: number): Promise<string> {
  const hit = cache.get(filePath)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(filePath)
  if (pending) return pending

  const promise = new Promise<string>((resolve, reject) => {
    queue.push(async () => {
      try {
        const cached = await fetchCachedCover(filePath, version)
        if (cached) {
          cache.set(filePath, cached)
          resolve(cached)
          return
        }
        const dataUrl = await renderThumb(filePath)
        const url = await toObjectUrl(dataUrl)
        cache.set(filePath, url)
        resolve(url)
      } catch (err) {
        reject(err)
      } finally {
        inflight.delete(filePath)
        active -= 1
        pump()
      }
    })
    pump()
  })
  inflight.set(filePath, promise)
  return promise
}

export function forgetThumb(filePath: string) {
  cache.delete(filePath)
}