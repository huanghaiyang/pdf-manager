<template>
  <div class="reader">
    <div class="reader-toolbar">
      <button class="icon-btn" title="返回书库" @click="backToLibrary">
        <Icon name="arrowLeft" :size="17" />
      </button>
      <button
        class="icon-btn"
        :class="{ active: !ui.sidebarCollapsed }"
        title="书库侧栏"
        @click="ui.sidebarCollapsed = !ui.sidebarCollapsed"
      >
        <Icon name="panel" :size="16" />
      </button>

      <div class="reader-title">
        {{ doc?.name }}
        <small>{{ reader.pageCount }} 页</small>
      </div>

      <div class="page-nav">
        <button class="icon-btn" title="上一页 (←)" @click="reader.goRelative(-1)">
          <Icon name="chevronLeft" :size="15" />
        </button>
        <input v-model="pageInput" inputmode="numeric" @keydown.enter="gotoInput" @blur="syncPageInput" />
        <span>/ {{ reader.pageCount }}</span>
        <button class="icon-btn" title="下一页 (→)" @click="reader.goRelative(1)">
          <Icon name="chevronRight" :size="15" />
        </button>
      </div>

      <div class="divider" />

      <div class="page-nav">
        <button class="icon-btn" title="缩小 (-)" @click="reader.zoomBy(0.87)">
          <Icon name="minus" :size="15" />
        </button>
        <span class="zoom-label">{{ Math.round(reader.zoom * 100) }}%</span>
        <button class="icon-btn" title="放大 (+)" @click="reader.zoomBy(1.15)">
          <Icon name="plus" :size="15" />
        </button>
        <button class="icon-btn" title="适应宽度 (0)" @click="reader.setFit('width')">
          <Icon name="fitWidth" :size="16" />
        </button>
        <button class="icon-btn" title="适应整页" @click="reader.setFit('page')">
          <Icon name="fitPage" :size="16" />
        </button>
        <button
          class="icon-btn"
          :class="{ active: library.settings.spread }"
          title="双页对开 (D)"
          @click="toggleSpread"
        >
          <Icon name="spread" :size="16" />
        </button>
        <button
          class="icon-btn"
          :class="{ active: ui.focusMode }"
          title="专注模式 (F)"
          @click="toggleFocus"
        >
          <Icon name="focus" :size="16" />
        </button>
      </div>

      <div class="divider" />

      <div class="mode-group">
        <button class="mode-btn" :class="{ active: reader.mode === 'pan' }" @click="reader.setMode('pan')">
          <Icon name="bookOpen" :size="13" />浏览
        </button>
        <button class="mode-btn" :class="{ active: reader.mode === 'draw' }" @click="reader.setMode('draw')">
          <Icon name="highlight" :size="13" />划线
        </button>
      </div>

      <div v-if="reader.mode === 'draw'" class="mode-group tool-types">
        <button
          v-for="type in drawTypes"
          :key="type.value"
          class="mode-btn"
          :class="{ active: reader.drawType === type.value }"
          :title="type.hint"
          @click="reader.setDrawStyle(type.value)"
        >
          <Icon :name="type.icon" :size="13" />
          {{ type.label }}
        </button>
      </div>

      <div style="margin-left: auto; display: flex; align-items: center; gap: 6px">
        <select v-model="library.settings.paper" class="select" @change="library.scheduleSave()">
          <option value="paper">原纸</option>
          <option value="sepia">暖黄</option>
          <option value="night">夜间</option>
        </select>
        <button
          class="icon-btn"
          :class="{ active: ui.helpOpen }"
          title="快捷键 (?)"
          @click="ui.helpOpen = true"
        >
          <span class="help-glyph">?</span>
        </button>
        <button
          class="icon-btn"
          :class="{ active: reader.panelOpen && reader.panel === 'ai' }"
          title="AI 阅读助手"
          @click="openAiPanel"
        >
          <Icon name="sparkles" :size="16" />
        </button>
        <button
          class="icon-btn"
          :class="{ active: reader.panelOpen && reader.panel === 'search' }"
          title="全文检索"
          @click="openPanel('search')"
        >
          <Icon name="search" :size="16" />
        </button>
        <button
          class="icon-btn"
          :class="{ active: reader.panelOpen }"
          title="批注与目录"
          @click="reader.panelOpen = !reader.panelOpen"
        >
          <Icon name="note" :size="16" />
        </button>
      </div>
    </div>

    <div class="reader-body">
      <div ref="stage" class="reader-stage">
        <div ref="host" class="stage-host" />

        <div v-if="reader.loading" class="stage-overlay">
          <div class="stage-card">
            <span class="spinner" />
            正在打开 PDF…
          </div>
        </div>

        <div v-else-if="reader.error" class="stage-overlay" style="pointer-events: auto">
          <div class="stage-card" style="flex-direction: column; align-items: flex-start; max-width: 420px">
            <div style="font-size: 13px">{{ reader.error }}</div>
            <button class="btn" style="margin-top: 10px" @click="backToLibrary">返回书库</button>
          </div>
        </div>

        <div
          class="scroll-rail"
          @pointerdown.self="startRailDrag"
        >
          <div ref="railTrack" class="rail-track" />
          <div class="rail-thumb" :style="railStyle" @pointerdown.stop="startRailDrag" />
        </div>

        <AnnotationEditor
          v-if="editorAnn"
          :annotation="editorAnn"
          :left="editorPos.left"
          :top="editorPos.top"
          @update="onUpdateAnnotation"
          @delete="onDeleteAnnotation"
          @close="creating = null"
        />

        <div v-if="floatVisible && ai.selection" class="text-float" :style="{ left: `${floatPos.left}px`, top: `${floatPos.top}px` }">
          <span class="text-float-icon"><Icon name="sparkles" :size="14" /></span>
          <button @click="askFromSelection('explain')">解释</button>
          <button @click="askFromSelection('translate')">翻译</button>
          <button @click="askFromSelection('summary')">总结</button>
          <button class="accent" @click="openAiPanel">追问</button>
        </div>

        <div v-if="ui.focusMode" class="focus-hint">专注模式 · <kbd>F</kbd> 退出</div>
      </div>

      <ReaderSidePanel v-if="reader.panelOpen && !ui.focusMode" />
    </div>

    <div class="reader-status">
      <span><span class="status-dot" />{{ doc?.group || "PDF" }}</span>
      <span>第 {{ pageLabel }} / {{ reader.pageCount }} 页</span>
      <span>{{ Math.round(reader.progressRatio * 100) }}% 位置</span>
      <span>{{ reader.annotations.length }} 条批注</span>
      <div class="right">
        <span v-if="reader.renderCount">渲染中 {{ reader.renderCount }}</span>
        <span v-else>渲染就绪</span>
        <span>{{ library.saving ? "保存中…" : "已保存到本地" }}</span>
        <span>{{ reader.zoom.toFixed(2) }}×</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLibraryStore } from '../stores/library'
import { useReaderStore } from '../stores/reader'
import { useUiStore } from '../stores/ui'
import { PdfView, type CreateSelection, type TextSelection } from '../pixi/PdfView'
import type { Annotation, AnnotationType } from '../types'
import AnnotationEditor from './AnnotationEditor.vue'
import ReaderSidePanel from './ReaderSidePanel.vue'
import Icon from './Icon.vue'
import { useAiStore } from '../stores/ai'

const library = useLibraryStore()
const reader = useReaderStore()
const ui = useUiStore()
const ai = useAiStore()

const host = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const railTrack = ref<HTMLElement>()
const pageInput = ref('1')
const creating = ref<{ id: string; screen: { x: number; y: number; w: number; h: number } } | null>(null)
const floatVisible = ref(false)
const floatPos = ref({ left: 0, top: 0 })

let view: PdfView | null = null
let railDragging = false

const doc = computed(() => reader.doc)
const pageLabel = computed(() =>
  reader.pageEnd && reader.pageEnd !== reader.page ? `${reader.page}-${reader.pageEnd}` : `${reader.page}`
)
const annotations = computed(() => reader.annotations)
const editorAnn = computed(() =>
  creating.value ? annotations.value.find((a) => a.id === creating.value!.id) || null : null
)

const drawTypes: Array<{ value: AnnotationType; label: string; icon: string; hint: string }> = [
  { value: 'highlight', label: '高亮', icon: 'highlight', hint: '高亮 (H)' },
  { value: 'underline', label: '划线', icon: 'underline', hint: '划线 (U)' },
  { value: 'emphasis', label: '重点', icon: 'emphasis', hint: '重点 (E)' },
  { value: 'note', label: '备注', icon: 'note', hint: '区域备注 (N)' }
]

const editorPos = computed(() => {
  const screen = creating.value?.screen
  const W = host.value?.clientWidth || 900
  const H = host.value?.clientHeight || 700
  if (!screen) return { left: 40, top: 40 }
  let left = screen.x + screen.w + 14
  if (left + 340 > W) left = Math.max(12, screen.x - 340)
  let top = screen.y
  if (top + 330 > H) top = Math.max(10, H - 340)
  return { left, top: Math.max(10, top) }
})

const railStyle = computed(() => {
  const ratio = Math.max(0, Math.min(1, reader.progressRatio))
  return {
    top: `calc(${ratio * 100}% - ${ratio * 40}px)`,
    height: '40px'
  }
})

function refreshFloat() {
  const sel = ai.selection
  if (!sel || !view) {
    floatVisible.value = false
    return
  }
  const screen = view.screenRectFor(sel.page, sel.rect)
  if (!screen) {
    floatVisible.value = false
    return
  }
  const W = host.value?.clientWidth || 900
  const width = 268
  const left = Math.max(10, Math.min(W - width - 10, screen.x + screen.w / 2 - width / 2))
  const above = screen.y - 46
  const top = above > 8 ? above : screen.y + screen.h + 10
  floatPos.value = { left, top }
  floatVisible.value = true
}

function handleTextSelect(payload: TextSelection | null) {
  if (!payload) {
    ai.setSelection(null)
    floatVisible.value = false
    return
  }
  ai.setSelection({
    text: payload.quote,
    page: payload.page,
    rect: payload.rect,
    book: doc.value?.name || ''
  })
  refreshFloat()
}

function openAiPanel() {
  if (ui.focusMode) {
    ui.focusMode = false
    reader.panelOpen = true
  }
  reader.panel = 'ai'
  reader.panelOpen = true
}

function askFromSelection(task: 'explain' | 'translate' | 'summary') {
  if (!ai.selection) return
  openAiPanel()
  ai.ask(task)
}

async function initView() {
  if (view || !reader.pdf || !host.value) return
  const saved = doc.value?.progress
  const restoreZoom = library.settings.spread ? 1 : Math.min(4.5, Math.max(0.35, saved?.zoom || 1))
  view = new PdfView(host.value, reader.pdf, {
    gap: library.settings.pageGap,
    paper: library.settings.paper,
    zoom: restoreZoom,
    spread: library.settings.spread,
    docKey: doc.value?.path || 'doc',
    callbacks: {
      onPageChange: (page, second) => {
        reader.setPage(page, second)
        pageInput.value = String(page)
      },
      onCreate: handleCreate,
      onTextSelect: handleTextSelect,
      onSelect: (id, rect) => {
        reader.selectedId = id
        view?.setSelected(id)
        if (id && rect) {
          creating.value = { id, screen: rect }
        } else {
          creating.value = null
        }
      },
      onZoom: (zoom) => {
        reader.zoom = zoom
        reader.scheduleViewSave()
        refreshFloat()
      },
      onScroll: (ratio) => {
        reader.progressRatio = ratio
        reader.scheduleViewSave()
        refreshFloat()
      },
      onStatus: (status) => {
        reader.renderCount = status.rendering
      }
    }
  })
  await view.init()
  reader.attachView(view)
  view.setAnnotations(annotations.value)
  view.setMode(reader.mode)
  view.setDrawStyle(reader.drawType, reader.drawColor)
  view.setPaper(library.settings.paper)
  const startPage = doc.value?.progress?.page || 1
  reader.pageCount = reader.pdf.numPages
  reader.setPage(startPage)
  view.jumpToPage(startPage, saved?.offset || 0)
  pageInput.value = String(reader.page)
}

function handleCreate(payload: CreateSelection) {
  if (!doc.value) return
  const created = library.addAnnotation(doc.value.id, {
    page: payload.page,
    x: payload.rect.x,
    y: payload.rect.y,
    w: payload.rect.w,
    h: payload.rect.h,
    rects: payload.rects,
    quote: payload.quote,
    type: reader.drawType,
    color: reader.drawColor,
    note: ''
  })
  if (!created) return
  view?.setAnnotations(annotations.value)
  reader.selectedId = created.id
  view?.setSelected(created.id)
  creating.value = { id: created.id, screen: payload.screen }
}

function onUpdateAnnotation(patch: Partial<Annotation>) {
  if (!doc.value || !creating.value) return
  library.updateAnnotation(doc.value.id, creating.value.id, patch)
}

function onDeleteAnnotation() {
  if (!doc.value || !creating.value) return
  const id = creating.value.id
  library.removeAnnotation(doc.value.id, id)
  creating.value = null
  reader.selectedId = null
  view?.setSelected(null)
  view?.setAnnotations(annotations.value)
  ui.toast('批注已删除')
}

function gotoInput() {
  const n = parseInt(pageInput.value, 10)
  if (!Number.isNaN(n)) reader.jumpTo(n)
  syncPageInput()
}

function syncPageInput() {
  pageInput.value = String(reader.page)
}

function openPanel(tab: 'outline' | 'thumbs' | 'notes' | 'search' | 'ai') {
  reader.panel = tab
  reader.panelOpen = true
}

function startRailDrag() {
  railDragging = true
  window.addEventListener('pointermove', onRailMove)
  window.addEventListener('pointerup', endRailDrag, { once: true })
}

function onRailMove(e: PointerEvent) {
  if (!railDragging || !railTrack.value) return
  const rect = railTrack.value.getBoundingClientRect()
  const ratio = (e.clientY - rect.top) / rect.height
  view?.scrollToRatio(Math.max(0, Math.min(1, ratio)))
}

function endRailDrag() {
  railDragging = false
  window.removeEventListener('pointermove', onRailMove)
}

function toggleSpread() {
  library.setSetting('spread', !library.settings.spread)
}

let panelBeforeFocus = true

function toggleFocus() {
  if (ui.focusMode) {
    ui.focusMode = false
    reader.panelOpen = panelBeforeFocus
    return
  }
  panelBeforeFocus = reader.panelOpen
  reader.panelOpen = false
  ui.focusMode = true
}

function setDraw(type: AnnotationType) {
  reader.setDrawStyle(type)
  reader.setMode('draw')
}

function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null
  if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return

  if (e.key === 'Escape') {
    if (ui.helpOpen) {
      ui.helpOpen = false
      return
    }
    if (ui.focusMode) {
      toggleFocus()
      return
    }
    if (ai.selection) {
      view?.clearTextSelection()
      handleTextSelect(null)
      return
    }
    if (creating.value) creating.value = null
    else if (reader.selectedId) reader.select(null)
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return

  switch (e.key) {
    case 'ArrowRight':
    case 'PageDown':
      e.preventDefault()
      reader.goRelative(1)
      break
    case 'ArrowLeft':
    case 'PageUp':
      e.preventDefault()
      reader.goRelative(-1)
      break
    case '+':
    case '=':
      e.preventDefault()
      reader.zoomBy(1.15)
      break
    case '-':
      e.preventDefault()
      reader.zoomBy(0.87)
      break
    case '0':
      reader.setFit('width')
      break
    case 'd':
    case 'D':
      toggleSpread()
      break
    case 'f':
    case 'F':
      toggleFocus()
      break
    case 'h':
    case 'H':
      setDraw('highlight')
      break
    case 'u':
    case 'U':
      setDraw('underline')
      break
    case 'e':
    case 'E':
      setDraw('emphasis')
      break
    case 'n':
    case 'N':
      setDraw('note')
      break
    default:
      break
  }
}

watch(
  () => reader.pdf,
  (pdf) => {
    if (pdf && !view) initView()
  },
  { immediate: true }
)

watch(
  () => reader.page,
  (page) => {
    pageInput.value = String(page)
    refreshFloat()
  }
)

watch(
  () => reader.selectedId,
  (id) => {
    view?.setSelected(id)
    if (!id) creating.value = null
  }
)

watch(
  annotations,
  (list) => {
    view?.setAnnotations(list)
  },
  { deep: true }
)

watch(
  () => library.settings.paper,
  (paper) => view?.setPaper(paper)
)

watch(
  () => library.settings.pageGap,
  (gap) => view?.setGap(gap)
)

watch(
  () => library.settings.spread,
  (on) => view?.setSpread(on)
)

watch(
  () => reader.drawType,
  () => view?.setDrawStyle(reader.drawType, reader.drawColor)
)

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', refreshFloat)
  void ai.loadConfig()
  if (reader.pdf) initView()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('pointermove', onRailMove)
  window.removeEventListener('resize', refreshFloat)
  ai.clearSelection()
  if (view) {
    view.destroy()
    view = null
  }
  reader.detachView()
})

async function backToLibrary() {
  reader.persistView()
  ai.clearSelection()
  await library.flush()
  await reader.close()
  ui.focusMode = false
  ui.sidebarCollapsed = false
}
</script>

<style scoped>
.reader-title {
  min-width: 0;
}

.help-glyph {
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 1px solid currentColor;
  font-size: 10px;
  line-height: 1;
}

.focus-hint {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: rgba(12, 15, 21, 0.72);
  backdrop-filter: blur(8px);
  color: var(--ink-2);
  font-size: 11px;
  letter-spacing: 0.04em;
  pointer-events: none;
  z-index: 6;
}

.focus-hint kbd {
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid var(--line-strong);
  color: var(--ink);
  font-family: inherit;
  font-size: 10px;
}
@media (max-width: 1500px) {
  .tool-types .mode-btn {
    padding: 0 6px;
    font-size: 10.5px;
  }
}
@media (max-width: 1320px) {
  .zoom-label {
    min-width: 38px;
  }
  .reader-title small {
    display: none;
  }
}
@media (max-width: 1180px) {
  .tool-types {
    display: none;
  }
}
</style>