<template>
  <Teleport to="body">
    <div class="modal-overlay" @click.self="close">
      <div class="modal">
        <div class="modal-head">
          <h3>添加 PDF 文件夹</h3>
          <p>
            选择一个磁盘目录，墨读会递归扫描其中的 PDF 文件并加入书库。原始文件不会被复制或修改。
          </p>
        </div>

        <div class="modal-body">
          <div class="path-field">
            <input
              ref="inputRef"
              v-model="folderPath"
              placeholder="例如 D:\量子力学教材合集"
              spellcheck="false"
              @keydown.enter="preview"
              @input="result = null"
            />
            <button class="btn" :disabled="picking" @click="browse">
              <span v-if="picking" class="spinner" />
              <Icon v-else name="folder" :size="15" />
              浏览…
            </button>
            <button class="btn" :disabled="scanning || !folderPath.trim()" @click="preview">
              扫描
            </button>
          </div>

          <div v-if="error" class="scan-result" style="border-color: rgba(239,115,115,.4); color: var(--danger)">
            {{ error }}
          </div>

          <div v-if="result" class="scan-result">
            <div>
              <b>{{ result.total }}</b> 个 PDF · {{ result.dirCount }} 个子文件夹
            </div>
            <div style="margin-top:4px; color: var(--ink-3)">
              {{ result.path }}
              <template v-if="result.truncated">（层级过深，部分目录已跳过）</template>
            </div>
            <div v-if="result.files.length" style="margin-top:8px; color: var(--ink-2)">
              前几本：{{ result.files.slice(0, 3).map((f) => f.name).join(' · ') }}
              <template v-if="result.total > 3">…</template>
            </div>
          </div>

          <div v-if="recent.length && !result" class="modal-note">
            最近添加：
            <button
              v-for="source in recent"
              :key="source.id"
              class="link-btn"
              @click="folderPath = source.path; preview()"
            >
              {{ source.name }}
            </button>
          </div>

          <div class="modal-note">
            书库索引、阅读进度与划线批注都保存在本地
            <b>data/library.json</b>，关闭程序不会丢失。
          </div>
        </div>

        <div class="modal-foot">
          <button class="btn ghost" @click="close">取消</button>
          <button class="btn primary" :disabled="scanning || !folderPath.trim()" @click="confirm">
            <span v-if="scanning" class="spinner" style="border-top-color: #241a08" />
            <Icon v-else name="folderPlus" :size="15" />
            {{ result ? `添加 ${result.total} 个 PDF` : "扫描并添加" }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { api } from '../api'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import type { ScanResult } from '../types'
import Icon from './Icon.vue'

const library = useLibraryStore()
const ui = useUiStore()

const folderPath = ref('')
const scanning = ref(false)
const picking = ref(false)
const error = ref('')
const result = ref<ScanResult | null>(null)
const inputRef = ref<HTMLInputElement>()

const recent = computed(() => [...library.sources].sort((a, b) => b.lastScanAt - a.lastScanAt).slice(0, 3))

onMounted(async () => {
  await nextTick()
  inputRef.value?.focus()
  window.addEventListener('keydown', onKey)
})

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

function close() {
  window.removeEventListener('keydown', onKey)
  ui.addSourceOpen = false
}

async function browse() {
  picking.value = true
  error.value = ''
  try {
    const picked = await library.pickFolder(folderPath.value.trim() || undefined)
    if (picked.error) {
      error.value = picked.hint ? `${picked.error}\n${picked.hint}` : picked.error
      return
    }
    if (picked.cancelled || !picked.path) return
    folderPath.value = picked.path
    await preview()
  } catch (err: any) {
    error.value = err.message || '打开文件夹选择框失败'
  } finally {
    picking.value = false
  }
}

async function preview() {
  const target = folderPath.value.trim().replace(/^"|"$/g, '')
  if (!target) return
  folderPath.value = target
  scanning.value = true
  error.value = ''
  result.value = null
  try {
    result.value = await api.scan(target)
  } catch (err: any) {
    error.value = err.message || '扫描失败'
  } finally {
    scanning.value = false
  }
}

async function confirm() {
  if (!folderPath.value.trim()) return
  if (!result.value) {
    await preview()
    if (!result.value) return
  }
  scanning.value = true
  error.value = ''
  try {
    const { scan, added, removed } = await library.importFolder(result.value.path)
    ui.toast(
      `已添加「${scan.name}」：${scan.total} 个 PDF${added ? `，新增 ${added} 本` : ""}${
        removed ? `，清理 ${removed} 本失效文件` : ""
      }`,
      'success',
      4200
    )
    close()
  } catch (err: any) {
    error.value = err.message || '添加失败'
  } finally {
    scanning.value = false
  }
}
</script>

<style scoped>
.link-btn {
  border: 0;
  background: transparent;
  padding: 0 4px;
  color: var(--accent);
  font-size: 11.5px;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.modal-note b {
  color: var(--ink-2);
}
.scan-result {
  white-space: pre-wrap;
}
</style>