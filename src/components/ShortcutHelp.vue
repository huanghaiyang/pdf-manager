<template>
  <div class="help-mask" @pointerdown.self="$emit('close')">
    <div class="help-card" role="dialog" aria-label="快捷键">
      <div class="help-head">
        <div>
          <div class="help-eyebrow">Shortcuts</div>
          <h2>快捷键</h2>
        </div>
        <button class="icon-btn" title="关闭 (Esc)" @click="$emit('close')">
          <Icon name="x" :size="17" />
        </button>
      </div>

      <div class="help-cols">
        <section v-for="group in groups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <div v-for="item in group.items" :key="item.key + item.label" class="help-row">
            <span>{{ item.label }}</span>
            <kbd>{{ item.key }}</kbd>
          </div>
        </section>
      </div>

      <div class="help-foot">
        按 <kbd>?</kbd> 或 <kbd>Esc</kbd> 关闭 · 笔记输入框中快捷键自动让位
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import Icon from './Icon.vue'

const emit = defineEmits<{ close: [] }>()

const groups = [
  {
    title: '阅读',
    items: [
      { label: '上一页 / 下一页', key: '← →' },
      { label: '放大 / 缩小', key: '+ −' },
      { label: '双击画布缩放', key: '100% ⇄ 200%' },
      { label: '适应宽度', key: '0' },
      { label: '双页对开', key: 'D' },
      { label: '专注模式', key: 'F' }
    ]
  },
  {
    title: '批注',
    items: [
      { label: '高亮', key: 'H' },
      { label: '划线', key: 'U' },
      { label: '重点', key: 'E' },
      { label: '备注', key: 'N' },
      { label: '退出 / 取消选中', key: 'Esc' }
    ]
  },
  {
    title: '书库',
    items: [
      { label: '聚焦搜索框', key: '/' },
      { label: '打开书籍', key: '点击封面' },
      { label: '快捷键帮助', key: '?' }
    ]
  }
]

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<style scoped>
.help-mask {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(4, 6, 10, 0.55);
  backdrop-filter: blur(6px);
  animation: fade 0.16s ease;
}

.help-card {
  width: min(680px, 100%);
  border: 1px solid var(--line-strong);
  border-radius: 16px;
  background: var(--panel);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
  padding: 22px 24px 16px;
  animation: rise 0.18s ease;
}

.help-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 16px;
}

.help-eyebrow {
  font-size: 10px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-3);
}

.help-head h2 {
  margin: 4px 0 0;
  font-family: var(--font-serif, "Songti SC", serif);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.help-cols {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px 26px;
}

.help-cols h3 {
  margin: 0 0 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--accent);
}

.help-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 0;
  font-size: 12.5px;
  color: var(--ink-2);
  border-bottom: 1px dashed var(--line);
}

.help-row:last-child {
  border-bottom: none;
}

kbd {
  flex: none;
  min-width: 22px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--line-strong);
  background: var(--panel-2);
  color: var(--ink);
  font-family: inherit;
  font-size: 11px;
  text-align: center;
}

.help-foot {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  color: var(--ink-3);
  text-align: center;
}

@keyframes fade {
  from {
    opacity: 0;
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.985);
  }
}

@media (max-width: 720px) {
  .help-cols {
    grid-template-columns: 1fr;
  }
}
</style>