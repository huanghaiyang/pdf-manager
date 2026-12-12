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

async function renderThumb(filePath: string): Promise<string> {
  const task = loadPdf(pdfUrl(filePath), {
    disableAutoFetch: true,
    rangeChunkSize: 131072
  })
  const doc = await task.promise
  try {
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(300 / base.width, 2)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, background: '#ffffff' } as any).promise
    return canvas.toDataURL('image/jpeg', 0.72)
  } finally {
    doc.destroy().catch(() => {})
  }
}

export function getThumb(filePath: string) {
  return cache.get(filePath)
}

export function loadThumb(filePath: string): Promise<string> {
  const hit = cache.get(filePath)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(filePath)
  if (pending) return pending

  const promise = new Promise<string>((resolve, reject) => {
    queue.push(async () => {
      try {
        const dataUrl = await renderThumb(filePath)
        cache.set(filePath, dataUrl)
        resolve(dataUrl)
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