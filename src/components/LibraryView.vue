<template>
  <section class="library">
    <div class="library-head">
      <div>
        <div class="eyebrow">Library · 本地 PDF 书房</div>
        <h1 class="library-title">{{ source ? source.name : "全部书库" }}</h1>
        <div class="library-path">
          <template v-if="source">
            <Icon name="folder" :size="13" />
            <span :title="source.path">{{ source.path }}</span>
            <span class="dot" />
            <span>{{ scopedCount }} 册</span>
          </template>
          <template v-else>
            <span>跨越 {{ library.sources.length }} 个文件夹 · {{ library.documents.length }} 册藏书</span>
          </template>
        </div>
      </div>

      <div class="library-stats">
        <div class="stat"><b>{{ scopedCount }}</b><span>册数</span></div>
        <div class="stat"><b>{{ localStats.reading }}</b><span>在读</span></div>
        <div class="stat"><b>{{ localStats.annotations }}</b><span>批注</span></div>
        <div class="stat"><b>{{ formatSize(localStats.size) }}</b><span>体积</span></div>
      </div>
    </div>

    <div class="toolbar-row">
      <button
        v-for="chip in filterChips"
        :key="chip.value"
        class="chip"
        :class="{ active: library.filters.filter === chip.value }"
        @click="library.setFilter(chip.value)"
      >
        {{ chip.label }}
      </button>

      <div class="toolbar-right">
        <button
          class="chip"
          :class="{ active: library.filters.groupMode === 'folder' }"
          @click="library.filters.groupMode = library.filters.groupMode === 'folder' ? 'none' : 'folder'"
        >
          按文件夹分组
        </button>
        <select v-model="library.settings.sort" class="select" @change="library.scheduleSave()">
          <option value="recent">最近阅读</option>
          <option value="name">书名</option>
          <option value="added">入库时间</option>
          <option value="progress">阅读进度</option>
        </select>
        <div class="segmented">
          <button :class="{ active: library.settings.view === 'grid' }" title="网格视图" @click="setView('grid')">
            <Icon name="grid" :size="14" />
          </button>
          <button :class="{ active: library.settings.view === 'list' }" title="列表视图" @click="setView('list')">
            <Icon name="list" :size="15" />
          </button>
        </div>
      </div>
    </div>

    <div v-if="!library.documents.length" class="empty">
      <div class="empty-card">
        <div class="empty-books"><i /><i /><i /><i /><i /></div>
        <h2>把你的 PDF 收进书房</h2>
        <p>
          选择一个磁盘文件夹，墨读会递归扫描其中所有 PDF，生成带有封面的书架；阅读进度、划线、重点与笔记全部保存在本地。
        </p>
        <div class="empty-actions">
          <button class="btn primary" @click="ui.addSourceOpen = true">
            <Icon name="folderPlus" :size="15" />选择文件夹
          </button>
          <button class="btn" :disabled="demoLoading" @click="importDemo">
            <span v-if="demoLoading" class="spinner" />
            <Icon v-else name="bookOpen" :size="15" />
            试读示例目录
          </button>
        </div>
        <div class="empty-hint">
          示例：<code>D:\量子力学教材合集</code><br />
          数据保存在项目内 <code>data/library.json</code>
        </div>
      </div>
    </div>

    <div v-else-if="!library.filteredDocs.length" class="empty" style="min-height: 42vh">
      <div class="empty-card" style="padding: 36px">
        <h2 style="font-size: 18px">没有匹配的书籍</h2>
        <p>换个关键词，或清除筛选条件再看看。</p>
        <div class="empty-actions">
          <button class="btn" @click="resetFilters">清除筛选</button>
        </div>
      </div>
    </div>

    <template v-else-if="library.settings.view === 'grid'">
      <div v-for="group in library.groupedDocs" :key="group.key || 'all'">
        <div v-if="group.key" class="group-heading">
          <b>{{ group.key }}</b>
          <span>{{ group.docs.length }}</span>
        </div>
        <div class="doc-grid">
          <DocCard
            v-for="doc in group.docs"
            :key="doc.id"
            :doc="doc"
            @open="openDoc"
            @star="toggleStar"
          />
        </div>
      </div>
    </template>

    <template v-else>
      <div v-for="group in library.groupedDocs" :key="group.key || 'all'">
        <div v-if="group.key" class="group-heading">
          <b>{{ group.key }}</b>
          <span>{{ group.docs.length }}</span>
        </div>
        <div class="doc-list">
          <div v-for="doc in group.docs" :key="doc.id" class="doc-row" @click="openDoc(doc)">
            <div class="row-icon"><Icon name="book" :size="15" /></div>
            <div style="min-width: 0">
              <div class="row-title">{{ doc.name }}</div>
              <div class="row-sub">{{ doc.rel }}</div>
            </div>
            <div class="row-progress">
              <i :style="{ width: `${(doc.progress?.percent || 0) * 100}%` }" />
            </div>
            <div class="row-meta">{{ doc.pageCount ? `${doc.pageCount} 页` : "—" }}</div>
            <div class="row-meta">
              <button
                class="doc-star"
                :class="{ on: doc.favorite }"
                style="opacity: 1; position: static; margin-left: auto; background: transparent; border-color: transparent"
                @click.stop="toggleStar(doc)"
              >
                <Icon name="star" :size="13" :filled="doc.favorite" />
              </button>
              {{ doc.annotations.length ? `${doc.annotations.length} 批注` : formatSize(doc.size) }}
            </div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLibraryStore } from '../stores/library'
import { useReaderStore } from '../stores/reader'
import { useUiStore } from '../stores/ui'
import { formatSize } from '../api'
import type { PdfDoc } from '../types'
import DocCard from './DocCard.vue'
import Icon from './Icon.vue'

const library = useLibraryStore()
const reader = useReaderStore()
const ui = useUiStore()
const demoLoading = ref(false)

const source = computed(() => library.activeSource)
const scopedCount = computed(() =>
  source.value
    ? library.documents.filter((d) => d.sourceId === source.value!.id).length
    : library.documents.length
)
const localStats = computed(() => {
  const docs = source.value
    ? library.documents.filter((d) => d.sourceId === source.value!.id)
    : library.documents
  return {
    reading: docs.filter(
      (d) => d.progress && d.progress.percent > 0.005 && d.progress.percent < 0.995
    ).length,
    annotations: docs.reduce((n, d) => n + d.annotations.length, 0),
    size: docs.reduce((n, d) => n + d.size, 0)
  }
})

const filterChips = [
  { value: 'all', label: '全部' },
  { value: 'reading', label: '在读' },
  { value: 'unread', label: '未读' },
  { value: 'favorite', label: '收藏' },
  { value: 'annotated', label: '有批注' }
] as const

async function openDoc(doc: PdfDoc) {
  await reader.open(doc)
  if (reader.error) ui.toast(reader.error, 'error', 5000)
}

function toggleStar(doc: PdfDoc) {
  library.toggleFavorite(doc.id)
}

function setView(view: 'grid' | 'list') {
  library.settings.view = view
  library.scheduleSave()
}

function resetFilters() {
  library.filters.query = ''
  library.filters.filter = 'all'
}

async function importDemo() {
  demoLoading.value = true
  try {
    const { scan, added } = await library.importFolder('D:\\量子力学教材合集')
    ui.toast(`已导入示例目录：${scan.total} 个 PDF，新增 ${added} 本`, 'success', 4200)
  } catch (err: any) {
    ui.toast(err.message || '示例目录导入失败', 'error', 5000)
  } finally {
    demoLoading.value = false
  }
}
</script>