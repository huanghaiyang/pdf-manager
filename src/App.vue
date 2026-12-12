<template>
  <div class="app" :data-theme="library.settings.theme">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark">墨</div>
        <div class="brand-text">
          <span class="brand-title">墨读</span>
          <span class="brand-sub">PDF Study</span>
        </div>
      </div>

      <div class="topbar-search">
        <Icon name="search" :size="15" />
        <input
          v-model="library.filters.query"
          placeholder="搜索书名、文件夹或标签…"
          spellcheck="false"
          @keydown.esc="library.filters.query = ''"
        />
      </div>

      <div class="topbar-actions">
        <span v-if="library.saving" class="saving-hint">保存中</span>
        <button class="icon-btn" :title="library.settings.theme === 'dark' ? '切换到浅色' : '切换到深色'" @click="library.toggleTheme()">
          <Icon :name="library.settings.theme === 'dark' ? 'sun' : 'moon'" :size="17" />
        </button>
        <button class="btn primary" @click="ui.addSourceOpen = true">
          <Icon name="folderPlus" :size="15" />
          添加文件夹
        </button>
      </div>
    </header>

    <div class="app-body">
      <SourceSidebar v-show="!ui.sidebarCollapsed" />
      <main class="main">
        <LibraryView v-if="!reader.docId" />
        <ReaderPane v-else />
      </main>
    </div>

    <AddSourceDialog v-if="ui.addSourceOpen" />
    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { onMounted, watchEffect } from 'vue'
import { useLibraryStore } from './stores/library'
import { useReaderStore } from './stores/reader'
import { useUiStore } from './stores/ui'
import Icon from './components/Icon.vue'
import SourceSidebar from './components/SourceSidebar.vue'
import LibraryView from './components/LibraryView.vue'
import ReaderPane from './components/ReaderPane.vue'
import AddSourceDialog from './components/AddSourceDialog.vue'
import ToastHost from './components/ToastHost.vue'

const library = useLibraryStore()
const reader = useReaderStore()
const ui = useUiStore()

watchEffect(() => {
  document.documentElement.dataset.theme = library.settings.theme
  document.documentElement.style.colorScheme = library.settings.theme
})

onMounted(async () => {
  await library.init()
  if (library.error) ui.toast(library.error, 'error')
})
</script>

<style scoped>
.saving-hint {
  font-size: 10.5px;
  color: var(--ink-3);
  letter-spacing: 0.08em;
}
</style>