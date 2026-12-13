import { Util } from 'pdfjs-dist'
import type { PDFPageProxy } from 'pdfjs-dist'
import type { Rect } from '../types'

export interface TextLine {
  rect: Rect
  text: string
}

const cache = new Map<string, TextLine[]>()

/** 把页面文字提取成“行”级矩形（归一化 0~1），用于划线吸附与检索高亮 */
export async function getPageLines(page: PDFPageProxy, key: string): Promise<TextLine[]> {
  const cached = cache.get(key)
  if (cached) return cached

  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const items: Array<{ rect: Rect; str: string }> = []

  for (const raw of content.items as any[]) {
    if (!raw || !raw.str || !raw.str.trim()) continue
    if (!raw.transform) continue
    const tx = Util.transform(viewport.transform, raw.transform)
    const fontHeight = Math.hypot(tx[2], tx[3])
    // item.width 已经是文本空间宽度，只需再乘视口缩放，不能再乘 tx 的横向缩放
    const width = raw.width * viewport.scale
    if (!width || !fontHeight) continue
    const x = Math.max(0, Math.min(1, tx[4] / viewport.width))
    items.push({
      rect: {
        x,
        y: (tx[5] - fontHeight) / viewport.height,
        w: Math.max(0, Math.min(width / viewport.width, 1 - x)),
        h: (fontHeight * 1.08) / viewport.height
      },
      str: raw.str
    })
  }

  items.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
  const lines: TextLine[] = []
  const tol = 0.005
  for (const item of items) {
    const last = lines[lines.length - 1]
    const nearSameLine =
      last &&
      Math.abs(last.rect.y - item.rect.y) < tol &&
      item.rect.x >= last.rect.x - 0.03 &&
      item.rect.x <= last.rect.x + last.rect.w + 0.08
    if (nearSameLine) {
      const x0 = Math.min(last.rect.x, item.rect.x)
      const x1 = Math.max(last.rect.x + last.rect.w, item.rect.x + item.rect.w)
      last.rect = {
        x: x0,
        y: Math.min(last.rect.y, item.rect.y),
        w: x1 - x0,
        h: Math.max(last.rect.h, item.rect.h)
      }
      last.text += item.str
    } else {
      lines.push({ rect: { ...item.rect }, text: item.str })
    }
  }

  cache.set(key, lines)
  return lines
}

export interface SnapResult {
  bbox: Rect
  rects: Rect[]
  quote: string
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** 将自由框选的区域吸附到文字行上 */
export function snapSelection(lines: TextLine[], rect: Rect): SnapResult | null {
  const picked: TextLine[] = []
  for (const line of lines) {
    const yOverlap =
      Math.min(line.rect.y + line.rect.h, rect.y + rect.h) - Math.max(line.rect.y, rect.y)
    const xOverlap =
      Math.min(line.rect.x + line.rect.w, rect.x + rect.w) - Math.max(line.rect.x, rect.x)
    if (yOverlap > Math.min(line.rect.h, rect.h) * 0.38 && xOverlap > Math.min(line.rect.w * 0.25, 0.012)) {
      picked.push(line)
    }
  }
  if (!picked.length) return null

  picked.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)

  // 首行从选区左端开始、末行到选区右端结束，中间行整行高亮
  const rects: Rect[] = picked.map((line, index) => {
    const isFirst = index === 0
    const isLast = index === picked.length - 1
    let x0 = line.rect.x
    let x1 = line.rect.x + line.rect.w
    if (isFirst) x0 = Math.max(x0, rect.x - 0.004)
    if (isLast) x1 = Math.min(x1, rect.x + rect.w + 0.004)
    if (x1 - x0 < line.rect.w * 0.18) {
      x0 = line.rect.x
      x1 = line.rect.x + line.rect.w
    }
    return {
      x: clamp01(x0),
      y: clamp01(line.rect.y),
      w: clamp01(x1 - x0),
      h: clamp01(line.rect.h)
    }
  })

  const x0 = Math.min(...rects.map((r) => r.x))
  const x1 = Math.max(...rects.map((r) => r.x + r.w))
  const y0 = Math.min(...rects.map((r) => r.y))
  const y1 = Math.max(...rects.map((r) => r.y + r.h))

  return {
    bbox: { x: clamp01(x0), y: clamp01(y0), w: clamp01(x1 - x0), h: clamp01(y1 - y0) },
    rects,
    quote: picked.map((l) => l.text).join('\n')
  }
}

export function clearTextCache(prefix?: string) {
  if (!prefix) {
    cache.clear()
    return
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
}