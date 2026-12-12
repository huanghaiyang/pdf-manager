<template>
  <div class="ann-editor" :style="{ left: `${left + offset.x}px`, top: `${top + offset.y}px` }" @pointerdown.stop @wheel.stop>
    <div class="editor-head" style="cursor: move" @pointerdown="startDrag">
      <Icon name="note" :size="14" />
      <b>第 {{ local.page }} 页批注</b>
      <button class="icon-btn" style="margin-left: auto" title="关闭 (Esc)" @click="$emit('close')">
        <Icon name="x" :size="14" />
      </button>
    </div>

    <div class="editor-type-row">
      <button
        v-for="type in types"
        :key="type.value"
        class="type-btn"
        :class="{ active: local.type === type.value }"
        @click="setType(type.value)"
      >
        <Icon :name="type.icon" :size="12" />
        {{ type.label }}
      </button>
    </div>

    <div class="swatches">
      <button
        v-for="color in colors"
        :key="color"
        class="swatch"
        :class="{ active: local.color === color }"
        :style="{ background: color }"
        :title="color"
        @click="setColor(color)"
      />
      <span style="margin-left: auto; font-size: 10px; color: var(--ink-3)">拖动可继续框选</span>
    </div>

    <div v-if="local.quote" class="editor-quote">{{ local.quote }}</div>
    <div v-else class="editor-hint">该页没有文字层（可能是扫描件），将保存为区域批注</div>

    <textarea
      v-model="local.note"
      placeholder="写下理解、疑问或推导思路…"
      @input="scheduleSave"
      @blur="flush"
    />

    <div class="editor-foot">
      <span class="hint">自动保存</span>
      <button class="btn ghost" style="color: var(--danger)" @click="$emit('delete')">删除</button>
      <button class="btn primary" @click="close">完成</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, reactive, watch } from 'vue'
import type { Annotation, AnnotationType } from '../types'
import Icon from './Icon.vue'

const props = defineProps<{
  annotation: Annotation
  left: number
  top: number
}>()

const emit = defineEmits<{
  update: [patch: Partial<Annotation>]
  delete: []
  close: []
}>()

const types: Array<{ value: AnnotationType; label: string; icon: string; color: string }> = [
  { value: 'highlight', label: '高亮', icon: 'highlight', color: '#f2c14e' },
  { value: 'underline', label: '划线', icon: 'underline', color: '#5aa9f7' },
  { value: 'emphasis', label: '重点', icon: 'emphasis', color: '#ef6f6f' },
  { value: 'note', label: '备注', icon: 'note', color: '#b28cff' }
]

const colors = ['#f2c14e', '#5aa9f7', '#ef6f6f', '#b28cff', '#67c48a']

const local = reactive({
  page: props.annotation.page,
  type: props.annotation.type,
  color: props.annotation.color,
  quote: props.annotation.quote || '',
  note: props.annotation.note || ''
})

let timer = 0
const offset = reactive({ x: 0, y: 0 })
let dragStart: { x: number; y: number; ox: number; oy: number } | null = null

function startDrag(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button')) return
  dragStart = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
  window.addEventListener('pointermove', onDrag)
  window.addEventListener('pointerup', endDrag, { once: true })
}

function onDrag(e: PointerEvent) {
  if (!dragStart) return
  offset.x = dragStart.ox + (e.clientX - dragStart.x)
  offset.y = dragStart.oy + (e.clientY - dragStart.y)
}

function endDrag() {
  dragStart = null
  window.removeEventListener('pointermove', onDrag)
}

watch(
  () => props.annotation.id,
  () => {
    offset.x = 0
    offset.y = 0
  }
)

watch(
  () => props.annotation,
  (annotation) => {
    local.page = annotation.page
    local.type = annotation.type
    local.color = annotation.color
    local.quote = annotation.quote || ''
    local.note = annotation.note || ''
  }
)

function setType(type: AnnotationType) {
  local.type = type
  const preset = types.find((t) => t.value === type)
  if (preset) local.color = preset.color
  flush()
  emit('update', { type: local.type, color: local.color })
}

function setColor(color: string) {
  local.color = color
  flush()
  emit('update', { color })
}

function scheduleSave() {
  if (timer) window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    emit('update', { note: local.note })
  }, 400)
}

function flush() {
  if (timer) {
    window.clearTimeout(timer)
    timer = 0
  }
  emit('update', { note: local.note })
}

function close() {
  flush()
  emit('close')
}

onBeforeUnmount(() => {
  if (timer) window.clearTimeout(timer)
  window.removeEventListener('pointermove', onDrag)
})
</script>