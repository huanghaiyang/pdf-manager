<template>
  <aside class="sidebar">
    <div class="sidebar-head">
      <span class="sidebar-title">书库</span>
      <button class="icon-btn" title="添加文件夹" @click="ui.addSourceOpen = true">
        <Icon name="plus" :size="15" />
      </button>
    </div>

    <div class="source-list">
      <div
        class="source-item"
        :class="{ active: !library.filters.activeSourceId }"
        @click="selectSource(null)"
      >
        <div class="source-icon"><Icon name="bookOpen" :size="15" /></div>
        <div class="source-main">
          <div class="source-name">
            全部书库
            <span class="source-count">{{ library.documents.length }}</span>
          </div>
          <div class="source-path">所有已添加的文件夹</div>
        </div>
      </div>

      <div
        v-for="source in library.sources"
        :key="source.id"
        class="source-item"
        :class="{ active: library.filters.activeSourceId === source.id }"
        :title="source.path"
        @click="selectSource(source.id)"
      >
        <div class="source-icon"><Icon name="folder" :size="15" /></div>
        <div class="source-main">
          <div class="source-name">
            {{ source.name }}
            <span class="source-count">{{ countOf(source.id) }}</span>
          </div>
          <div class="source-path">{{ source.path }}</div>
        </div>
        <div class="source-actions">
          <button class="icon-btn" title="重新扫描" @click.stop="rescan(source)">
            <Icon name="refresh" :size="13" />
          </button>
          <button class="icon-btn" title="移除文件夹" @click.stop="remove(source)">
            <Icon name="trash" :size="13" />
          </button>
        </div>
      </div>

      <div v-if="!library.sources.length" class="panel-empty">
        还没有添加文件夹<br />
        选择 PDF 所在目录即可入库
      </div>
    </div>

    <div class="sidebar-add">
      <button class="btn" @click="ui.addSourceOpen = true">
        <Icon name="folderPlus" :size="15" />
        添加 PDF 文件夹
      </button>
    </div>

    <div class="sidebar-foot">
      <div class="mini-stats">
        <div><span>{{ library.stats.docs }}</span><em>册</em></div>
        <div><span>{{ library.stats.annotations }}</span><em>批注</em></div>
        <div><span>{{ library.stats.reading }}</span><em>在读</em></div>
      </div>
      <div>本地存储 · data/library.json</div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { useLibraryStore } from '../stores/library'
import { useReaderStore } from '../stores/reader'
import { useUiStore } from '../stores/ui'
import type { Source } from '../types'
import Icon from './Icon.vue'

const library = useLibraryStore()
const reader = useReaderStore()
const ui = useUiStore()

function countOf(sourceId: string) {
  return library.documents.filter((d) => d.sourceId === sourceId).length
}

async function selectSource(id: string | null) {
  if (reader.docId) {
    if (reader.doc) {
      library.updateProgress(reader.doc.id, reader.page, reader.pageCount)
    }
    await reader.close()
  }
  library.filters.activeSourceId = id
}

async function rescan(source: Source) {
  ui.toast(`正在重新扫描「${source.name}」…`)
  try {
    const result = await library.rescan(source.id)
    if (result) {
      ui.toast(
        `「${source.name}」扫描完成：${result.scan.total} 个 PDF，新增 ${result.added} 本`,
        'success'
      )
    }
  } catch (err: any) {
    ui.toast(err.message || '扫描失败', 'error')
  }
}

function remove(source: Source) {
  const ok = window.confirm(
    `移除文件夹「${source.name}」？\n\n只删除书库记录与批注，不会删除磁盘上的 PDF 文件。`
  )
  if (!ok) return
  library.removeSource(source.id)
  ui.toast(`已移除「${source.name}」`, 'success')
}
</script>