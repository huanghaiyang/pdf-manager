import type { LibraryState, ScanResult } from './types'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init
  })
  if (!res.ok) {
    let message = `请求失败 (${res.status})`
    try {
      const data = await res.json()
      message = data.error || message
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }
  return res.json() as Promise<T>
}

export const api = {
  library: () => request<LibraryState>('/api/library'),
  saveLibrary: (state: LibraryState) =>
    request<{ ok: boolean }>('/api/library', {
      method: 'POST',
      body: JSON.stringify(state)
    }),
  scan: (path: string) =>
    request<ScanResult>('/api/scan', {
      method: 'POST',
      body: JSON.stringify({ path })
    }),
  pickFolder: (initialDir?: string) =>
    request<{ cancelled: boolean; path?: string; error?: string; hint?: string }>(
      '/api/pick-folder',
      { method: 'POST', body: JSON.stringify({ initialDir }) }
    ),
  reveal: (path: string) =>
    request<{ ok: boolean }>('/api/reveal', {
      method: 'POST',
      body: JSON.stringify({ path })
    })
}

export function pdfUrl(filePath: string) {
  return `/api/pdf?path=${encodeURIComponent(filePath)}`
}

export function formatSize(bytes: number) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  const mb = bytes / 1024 / 1024
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`
  return `${(mb / 1024).toFixed(1)} GB`
}

export function formatRelativeTime(ts: number | null) {
  if (!ts) return '未读'
  const diff = Date.now() - ts
  const min = 60 * 1000
  const hour = 60 * min
  const day = 24 * hour
  if (diff < min) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / min)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}