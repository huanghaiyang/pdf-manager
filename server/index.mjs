import express from 'express'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'data')
const LIB_PATH = path.join(DATA_DIR, 'library.json')
const COVERS_DIR = path.join(DATA_DIR, 'covers')
const DIST_DIR = path.join(ROOT, 'dist')
const PORT = Number(process.env.PDF_MANAGER_PORT || 5180)
const HOST = '127.0.0.1'

const DEFAULT_LIBRARY = {
  version: 1,
  sources: [],
  documents: [],
  settings: {
    theme: 'dark',
    paper: 'paper',
    view: 'grid',
    sort: 'recent',
    fitMode: 'width',
    pageGap: 16,
    spread: false
  },
  updatedAt: 0
}

let state = null
let writeChain = Promise.resolve()

async function loadLibrary() {
  try {
    const raw = await fsp.readFile(LIB_PATH, 'utf8')
    const parsed = JSON.parse(raw)
    state = {
      ...DEFAULT_LIBRARY,
      ...parsed,
      settings: { ...DEFAULT_LIBRARY.settings, ...(parsed.settings || {}) },
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : []
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[store] 读取书库失败，使用空书库:', err.message)
      try {
        await fsp.mkdir(DATA_DIR, { recursive: true })
        await fsp.copyFile(LIB_PATH, `${LIB_PATH}.broken-${Date.now()}`)
      } catch {}
    }
    state = JSON.parse(JSON.stringify(DEFAULT_LIBRARY))
  }
  return state
}

function saveLibrary(next) {
  const payload = { ...next, updatedAt: Date.now() }
  state = payload
  writeChain = writeChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true })
      const tmp = `${LIB_PATH}.${process.pid}.tmp`
      await fsp.writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8')
      await fsp.rename(tmp, LIB_PATH)
    })
    .catch((err) => console.error('[store] 写入书库失败:', err.message))
  return writeChain
}

/* ---------------- 文件夹扫描 ---------------- */

const PDF_EXT = new Set(['.pdf'])

function normalize(p) {
  return path.resolve(p)
}

async function scanFolder(rootPath, { maxDepth = 6 } = {}) {
  const root = normalize(rootPath)
  const rootStat = await fsp.stat(root)
  if (!rootStat.isDirectory()) {
    const err = new Error('该路径不是文件夹')
    err.status = 400
    throw err
  }

  const files = []
  let dirCount = 0
  let truncated = false
  const stack = [{ dir: root, depth: 0 }]

  while (stack.length) {
    const { dir, depth } = stack.pop()
    if (depth > maxDepth) {
      truncated = true
      continue
    }
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        dirCount += 1
        stack.push({ dir: full, depth: depth + 1 })
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase()
        if (!PDF_EXT.has(ext)) continue
        try {
          const st = await fsp.stat(full)
          const rel = path.relative(root, full)
          const segs = rel.split(path.sep)
          files.push({
            path: full,
            name: path.basename(entry.name, path.extname(entry.name)),
            file: entry.name,
            rel,
            group: segs.length > 1 ? segs[0] : '',
            size: st.size,
            mtime: st.mtimeMs
          })
        } catch {
          /* 忽略无权限文件 */
        }
      }
    }
  }

  files.sort((a, b) => a.rel.localeCompare(b.rel, 'zh-Hans-CN'))
  return {
    path: root,
    name: path.basename(root),
    files,
    dirCount,
    truncated,
    total: files.length
  }
}

/* ---------------- 工具：路径白名单 ---------------- */

function isInside(parent, child) {
  const rel = path.relative(parent, child)
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

function isAllowed(filePath) {
  const target = normalize(filePath)
  if (!state) return false
  return state.sources.some((s) => {
    const base = normalize(s.path)
    return target === base || isInside(base, target)
  })
}

/* ---------------- 封面缓存 ---------------- */

/** 路径 + 大小 + 修改时间决定缓存键，文件一变就自动失效 */
function coverKey(filePath, stat) {
  return crypto
    .createHash('sha1')
    .update(`${normalize(filePath)}|${stat.size}|${Math.floor(stat.mtimeMs)}`)
    .digest('hex')
}

const COVER_DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/

async function pruneCovers() {
  if (!state?.documents?.length) return
  try {
    const files = await fsp.readdir(COVERS_DIR)
    const valid = new Set()
    let missing = 0
    for (const doc of state.documents) {
      try {
        const st = await fsp.stat(doc.path)
        valid.add(`${coverKey(doc.path, st)}.jpg`)
      } catch {
        missing += 1
      }
    }
    /* 有文件暂时不可达（移动硬盘未插等）时不做清理，避免误删 */
    if (missing) return
    let removed = 0
    for (const name of files) {
      if (name.endsWith('.tmp')) {
        await fsp.unlink(path.join(COVERS_DIR, name)).catch(() => {})
        continue
      }
      if (valid.has(name)) continue
      await fsp.unlink(path.join(COVERS_DIR, name)).catch(() => {})
      removed += 1
    }
    if (removed) console.log(`[cover] 已清理 ${removed} 个失效封面缓存`)
  } catch {
    /* 目录不存在时忽略 */
  }
}

function pickFolder(initialDir) {
  return new Promise((resolve) => {
    const script = path.join(__dirname, 'scripts', 'pick-folder.ps1')
    const env = { ...process.env }
    if (initialDir) env.PDF_MANAGER_INITIAL_DIR = initialDir
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script],
      { windowsHide: true, timeout: 180000, encoding: 'utf8', env },
      (error, stdout) => {
        if (error) {
          resolve({ cancelled: false, error: error.message })
          return
        }
        const picked = String(stdout || '').trim()
        if (!picked) resolve({ cancelled: true })
        else resolve({ cancelled: false, path: picked })
      }
    )
  })
}

/* ---------------- App ---------------- */

const app = express()
app.use(express.json({ limit: '32mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, root: ROOT, dataFile: LIB_PATH, version: '1.0.0' })
})

app.get('/api/library', async (_req, res) => {
  if (!state) await loadLibrary()
  res.json(state)
})

app.post('/api/library', async (req, res) => {
  const body = req.body
  if (!body || !Array.isArray(body.documents) || !Array.isArray(body.sources)) {
    res.status(400).json({ error: '书库数据格式不正确' })
    return
  }
  await saveLibrary({
    ...DEFAULT_LIBRARY,
    ...body,
    settings: { ...DEFAULT_LIBRARY.settings, ...(body.settings || {}) }
  })
  res.json({ ok: true, savedAt: state.updatedAt })
})

app.post('/api/pick-folder', async (req, res) => {
  const result = await pickFolder(req.body?.initialDir)
  if (result.error) {
    res.status(500).json({
      error: `无法打开系统文件夹选择框：${result.error}`,
      hint: '可以直接在输入框中粘贴文件夹路径，例如 D:\\量子力学教材合集'
    })
    return
  }
  res.json(result)
})

app.post('/api/scan', async (req, res) => {
  const target = req.body?.path
  if (!target || typeof target !== 'string') {
    res.status(400).json({ error: '缺少文件夹路径' })
    return
  }
  try {
    const result = await scanFolder(target.trim().replace(/^"|"$/g, ''), {
      maxDepth: Number(req.body?.maxDepth) || 6
    })
    res.json(result)
  } catch (err) {
    res.status(err.status || 500).json({
      error:
        err.code === 'ENOENT'
          ? '文件夹不存在，请检查路径是否正确'
          : err.message || '扫描失败'
    })
  }
})

app.get('/api/pdf', async (req, res) => {
  const target = String(req.query.path || '')
  if (!target) {
    res.status(400).send('missing path')
    return
  }
  if (!state) await loadLibrary()
  if (!isAllowed(target)) {
    res.status(403).send('该文件不在已添加的文件夹内')
    return
  }
  let stat
  try {
    stat = await fsp.stat(target)
  } catch {
    res.status(404).send('文件不存在')
    return
  }

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'no-cache')

  const range = req.headers.range
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range)
    if (match) {
      let start = match[1] ? parseInt(match[1], 10) : 0
      let end = match[2] ? parseInt(match[2], 10) : stat.size - 1
      if (Number.isNaN(start) || start >= stat.size) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end()
        return
      }
      end = Math.min(end, stat.size - 1)
      res.status(206)
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
      res.setHeader('Content-Length', end - start + 1)
      fs.createReadStream(target, { start, end }).pipe(res)
      return
    }
  }

  res.setHeader('Content-Length', stat.size)
  fs.createReadStream(target).pipe(res)
})

/* 封面缓存：命中直接返回磁盘上的 JPEG，未命中由前端渲染后回传 */
app.get('/api/cover', async (req, res) => {
  const target = String(req.query.path || '')
  if (!target) {
    res.status(400).end()
    return
  }
  if (!state) await loadLibrary()
  if (!isAllowed(target)) {
    res.status(403).end()
    return
  }
  let stat
  try {
    stat = await fsp.stat(target)
  } catch {
    res.status(404).end()
    return
  }
  const file = path.join(COVERS_DIR, `${coverKey(target, stat)}.jpg`)
  try {
    await fsp.access(file)
  } catch {
    res.status(404).end()
    return
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  res.setHeader('Content-Type', 'image/jpeg')
  res.sendFile(file)
})

app.post('/api/cover', async (req, res) => {
  const target = String(req.body?.path || '')
  const data = String(req.body?.data || '')
  if (!target) {
    res.status(400).json({ error: '缺少路径' })
    return
  }
  if (!state) await loadLibrary()
  if (!isAllowed(target)) {
    res.status(403).json({ error: '该文件不在已添加的文件夹内' })
    return
  }
  const match = COVER_DATA_URL.exec(data)
  if (!match) {
    res.status(400).json({ error: '封面数据格式不正确' })
    return
  }
  const buffer = Buffer.from(match[1], 'base64')
  if (buffer.length < 256 || buffer.length > 3_000_000) {
    res.status(413).json({ error: '封面体积超出范围' })
    return
  }
  let stat
  try {
    stat = await fsp.stat(target)
  } catch {
    res.status(404).json({ error: '文件不存在' })
    return
  }
  const file = path.join(COVERS_DIR, `${coverKey(target, stat)}.jpg`)
  try {
    await fsp.mkdir(COVERS_DIR, { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    await fsp.writeFile(tmp, buffer)
    await fsp.rename(tmp, file)
  } catch (err) {
    res.status(500).json({ error: err.message || '封面写入失败' })
    return
  }
  res.json({ ok: true, bytes: buffer.length })
})

app.post('/api/reveal', async (req, res) => {
  const target = String(req.body?.path || '')
  if (!target) {
    res.status(400).json({ error: '缺少路径' })
    return
  }
  execFile('explorer.exe', [`/select,${normalize(target)}`], () => {})
  res.json({ ok: true })
})

/* pdf.js 的 CMap / 标准字体，保证中日韩 PDF 正常渲染 */
app.use('/api/pdfjs/cmaps', express.static(path.join(ROOT, 'node_modules/pdfjs-dist/cmaps')))
app.use(
  '/api/pdfjs/standard_fonts',
  express.static(path.join(ROOT, 'node_modules/pdfjs-dist/standard_fonts'))
)

/* 生产模式：托管构建产物 */
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { index: false }))
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
}

await loadLibrary()
app.listen(PORT, HOST, () => {
  console.log(`[pdf-manager] API 服务已启动  http://${HOST}:${PORT}`)
  console.log(`[pdf-manager] 书库数据文件      ${LIB_PATH}`)
  setTimeout(pruneCovers, 4000)
})