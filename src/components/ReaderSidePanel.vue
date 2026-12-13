<template>
  <aside class="side-panel">
    <div class="panel-tabs">
      <button class="panel-tab" :class="{ active: reader.panel === 'outline' }" @click="reader.panel = 'outline'">
        目录
      </button>
      <button class="panel-tab" :class="{ active: reader.panel === 'thumbs' }" @click="reader.panel = 'thumbs'">
        缩略
      </button>
      <button class="panel-tab" :class="{ active: reader.panel === 'notes' }" @click="reader.panel = 'notes'">
        批注 <em>{{ reader.annotations.length }}</em>
      </button>
      <button class="panel-tab" :class="{ active: reader.panel === 'search' }" @click="reader.panel = 'search'">
        检索
      </button>
      <button class="panel-tab ai-tab" :class="{ active: reader.panel === 'ai' }" @click="reader.panel = 'ai'">
        AI
      </button>
    </div>

    <div v-if="reader.panel === 'outline'" class="panel-body">
      <template v-if="flatOutline.length">
        <div
          v-for="(node, index) in flatOutline"
          :key="`${index}-${node.title}`"
          class="outline-row"
          :style="{ paddingLeft: `${8 + node.depth * 13}px` }"
          @click="node.page && reader.jumpTo(node.page)"
        >
          <span class="idx">{{ index + 1 }}</span>
          <span class="outline-title" :title="node.title">{{ node.title }}</span>
          <span v-if="node.page" class="outline-page">P{{ node.page }}</span>
        </div>
      </template>
      <div v-else class="panel-empty">
        这份 PDF 没有内嵌目录。<br />
        可以直接用工具栏的页码框跳转，或试试「检索」定位关键词。
      </div>
    </div>

    <div v-else-if="reader.panel === 'thumbs'" class="panel-body">
      <PageThumbs />
    </div>

    <div v-else-if="reader.panel === 'notes'" class="panel-body">
      <div class="note-toolbar">
        <span>{{ filteredAnnotations.length }} 条记录</span>
        <button class="chip" style="height: 22px; font-size: 10.5px" :class="{ active: onlyNotes }" @click="onlyNotes = !onlyNotes">
          仅看笔记
        </button>
      </div>

      <div v-if="!filteredAnnotations.length" class="panel-empty">
        还没有批注。<br />
        打开「划线」模式，在页面上拖选文字即可自动吸附成高亮、划线或重点，并写下笔记。
      </div>

      <div
        v-for="annotation in filteredAnnotations"
        :key="annotation.id"
        class="note-card"
        :class="{ active: reader.selectedId === annotation.id }"
        @click="focusAnnotation(annotation)"
      >
        <div v-if="annotation.quote" class="note-quote">{{ annotation.quote }}</div>
        <div v-if="annotation.note" class="note-text">{{ annotation.note }}</div>
        <div class="note-meta">
          <span class="type-dot" :style="{ background: annotation.color }" />
          <span>{{ typeLabel(annotation.type) }}</span>
          <span>P{{ annotation.page }}</span>
          <span>{{ formatRelativeTime(annotation.updatedAt) }}</span>
          <button class="icon-btn del" title="删除批注" @click.stop="removeAnnotation(annotation)">
            <Icon name="trash" :size="12" />
          </button>
        </div>
      </div>
    </div>

    <div v-else-if="reader.panel === 'ai'" class="panel-body ai-body">
      <AiPanel />
    </div>

    <div v-else class="panel-body">
      <form class="panel-search" @submit.prevent="runSearch">
        <input v-model="query" placeholder="在全文里搜索…" spellcheck="false" />
        <button class="btn" type="submit" :disabled="reader.searching">
          <span v-if="reader.searching" class="spinner" style="width: 13px; height: 13px" />
          <Icon v-else name="search" :size="14" />
        </button>
      </form>

      <div v-if="reader.searching" class="search-progress">
        正在检索第 {{ reader.scannedPages }} / {{ reader.pageCount }} 页…
      </div>
      <div v-else-if="query && !reader.searchResults.length && reader.searchQuery" class="panel-empty">
        没有找到「{{ reader.searchQuery }}」。<br />
        <template v-if="reader.scannedPages >= reader.pageCount">
          这份 PDF 可能没有文字层（扫描件），检索不可用。
        </template>
      </div>
      <div v-else-if="!query" class="panel-empty">
        输入关键词后回车，会逐页提取文字并定位。<br />
        点击结果可跳转并高亮原文。
      </div>

      <div v-if="reader.searchResults.length" class="search-progress">
        共 {{ reader.searchResults.length }} 处匹配
        <span v-if="reader.searchResults.length >= 200">（已达上限，请使用更精确的关键词）</span>
      </div>
      <div
        v-for="hit in reader.searchResults"
        :key="`${hit.page}-${hit.index}`"
        class="search-result"
        @click="goHit(hit)"
      >
        <div class="search-page">第 {{ hit.page }} 页</div>
        <div v-html="highlight(hit.snippet)" />
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useReaderStore } from '../stores/reader'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import { formatRelativeTime } from '../api'
import type { Annotation, AnnotationType, OutlineNode, SearchHit } from '../types'
import Icon from './Icon.vue'
import PageThumbs from './PageThumbs.vue'
import AiPanel from './AiPanel.vue'

const reader = useReaderStore()
const library = useLibraryStore()
const ui = useUiStore()

const query = ref('')
const onlyNotes = ref(false)

const typeNames: Record<AnnotationType, string> = {
  highlight: '高亮',
  underline: '划线',
  emphasis: '重点',
  note: '备注'
}

const typeLabel = (type: AnnotationType) => typeNames[type]

const flatOutline = computed(() => {
  const list: OutlineNode[] = []
  const walk = (nodes: OutlineNode[]) => {
    for (const node of nodes) {
      list.push(node)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(reader.outline)
  return list
})

const filteredAnnotations = computed(() => {
  let list = reader.annotations
  if (onlyNotes.value) list = list.filter((a) => !!a.note)
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
})

function focusAnnotation(annotation: Annotation) {
  reader.jumpTo(annotation.page)
  reader.selectedId = annotation.id
  reader.view?.setSelected(annotation.id)
  reader.view?.flash(annotation.page, annotation.rects?.length ? annotation.rects : [annotation])
}

function removeAnnotation(annotation: Annotation) {
  if (!reader.doc) return
  library.removeAnnotation(reader.doc.id, annotation.id)
  if (reader.selectedId === annotation.id) {
    reader.selectedId = null
    reader.view?.setSelected(null)
  }
  ui.toast('批注已删除')
}

function runSearch() {
  const value = query.value.trim()
  if (reader.searchQuery !== value || !reader.searchResults.length) {
    reader.search(value)
  }
}

function goHit(hit: SearchHit) {
  reader.jumpTo(hit.page, { flash: { page: hit.page, rects: hit.rects } })
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function highlight(text: string) {
  const safe = escapeHtml(text)
  const needle = reader.searchQuery.trim()
  if (!needle) return safe
  const escaped = escapeHtml(needle).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return safe.replace(new RegExp(escaped, 'gi'), (m) => `<b>${m}</b>`)
}
</script>