<template>
  <div class="ai-panel">
    <div class="ai-head">
      <div>
        <div class="ai-eyebrow">READING COPILOT</div>
        <h3>AI 阅读助手</h3>
      </div>
      <button class="icon-btn" :title="editing ? '收起设置' : '模型设置'" @click="toggleEdit">
        <Icon name="settings" :size="15" />
      </button>
    </div>

    <form v-if="!ai.configured || editing" class="ai-config" @submit.prevent="save">
      <label>
        <span>Base URL</span>
        <input v-model="form.baseURL" placeholder="https://api.openai.com/v1" spellcheck="false" />
      </label>
      <label>
        <span>模型</span>
        <input v-model="form.model" placeholder="gpt-4o-mini / deepseek-chat" spellcheck="false" />
      </label>
      <label>
        <span>API Key</span>
        <input
          v-model="form.apiKey"
          type="password"
          :placeholder="ai.keyTail ? `已保存 ····${ai.keyTail}，留空则不修改` : 'sk-…'"
          spellcheck="false"
        />
      </label>
      <p class="ai-hint">
        支持任意 OpenAI 兼容接口（DeepSeek、通义、Moonshot、Ollama、vLLM 等）。Key 只保存在本机
        <code>data/ai.json</code>，不会写进书库或前端。
      </p>
      <div class="ai-config-actions">
        <button v-if="ai.configured" type="button" class="btn ghost" @click="editing = false">取消</button>
        <button class="btn" type="submit" :disabled="ai.saving">{{ ai.saving ? '保存中…' : '保存配置' }}</button>
      </div>
      <p v-if="ai.error" class="ai-error">{{ ai.error }}</p>
    </form>

    <template v-else>
      <div v-if="ai.selection" class="ai-quote">
        <div class="ai-quote-meta">
          <span>第 {{ ai.selection.page }} 页</span>
          <span>{{ ai.selection.text.length }} 字</span>
        </div>
        <p>{{ ai.selection.text }}</p>
      </div>
      <div v-else class="panel-empty">
        在页面上拖选一段文字，<br />这里会显示选中内容与 AI 操作。
      </div>

      <div v-if="ai.selection" class="ai-actions">
        <button class="chip" :class="{ active: ai.running }" @click="run('explain')">解释</button>
        <button class="chip" @click="run('translate')">翻译</button>
        <button class="chip" @click="run('summary')">总结</button>
        <button class="chip" :disabled="!ai.lastAnswer" @click="copyAnswer">复制回答</button>
        <button class="chip" :disabled="!ai.lastAnswer || ai.running" @click="saveNote">存为笔记</button>
      </div>

      <div ref="listEl" class="ai-thread">
        <div v-for="(msg, index) in ai.messages" :key="index" class="ai-msg" :class="msg.role">
          <div v-if="msg.role === 'user'" class="ai-bubble user">{{ msg.content }}</div>
          <div v-else class="ai-bubble assistant">
            <div v-if="!msg.content && ai.running" class="ai-typing"><span /><span /><span /></div>
            <div v-else class="ai-answer" v-html="format(msg.content)" />
            <div v-if="index === ai.messages.length - 1 && ai.running" class="ai-cursor" />
          </div>
        </div>
        <p v-if="ai.error" class="ai-error">{{ ai.error }}</p>
      </div>

      <form class="ai-ask" @submit.prevent="askFollowUp">
        <input
          v-model="question"
          :disabled="!ai.selection"
          placeholder="针对这段文字继续追问…"
          spellcheck="false"
        />
        <button v-if="ai.running" type="button" class="btn ghost" @click="ai.stop()">停止</button>
        <button v-else class="btn" type="submit" :disabled="!question.trim() || !ai.selection">发送</button>
      </form>
      <p class="ai-foot">
        {{ ai.model }} · 回答由模型生成，请结合原文核对
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { nextTick, reactive, ref, watch } from 'vue'
import { useAiStore, type AiTask } from '../stores/ai'
import { useReaderStore } from '../stores/reader'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import Icon from './Icon.vue'

const ai = useAiStore()
const reader = useReaderStore()
const library = useLibraryStore()
const ui = useUiStore()

const editing = ref(false)
const question = ref('')
const listEl = ref<HTMLElement>()

const form = reactive({
  baseURL: ai.baseURL,
  model: ai.model,
  apiKey: ''
})

watch(
  () => ai.configured,
  (on) => {
    editing.value = !on
  },
  { immediate: true }
)

watch(
  () => ai.baseURL,
  (v) => {
    if (!form.baseURL) form.baseURL = v
  }
)
watch(
  () => ai.model,
  (v) => {
    if (!form.model) form.model = v
  }
)

function toggleEdit() {
  if (!ai.configured) return
  editing.value = !editing.value
  if (editing.value) {
    form.baseURL = ai.baseURL
    form.model = ai.model
    form.apiKey = ''
  }
}

async function save() {
  const ok = await ai.saveConfig({
    baseURL: form.baseURL,
    model: form.model,
    apiKey: form.apiKey.trim() || undefined
  })
  if (ok) {
    editing.value = false
    form.apiKey = ''
    ui.toast('AI 配置已保存')
    if (ai.selection && ai.messages.length === 0) run('explain')
  }
}

function run(task: AiTask) {
  if (!ai.selection) return
  ai.ask(task)
}

function askFollowUp() {
  const q = question.value.trim()
  if (!q || !ai.selection) return
  ai.ask('chat', q)
  question.value = ''
}

function copyAnswer() {
  const text = ai.lastAnswer
  if (!text) return
  navigator.clipboard?.writeText(text).then(
    () => ui.toast('回答已复制'),
    () => ui.toast('复制失败，请手动选择文本', 'error')
  )
}

function saveNote() {
  const doc = reader.doc
  const sel = ai.selection
  const answer = ai.lastAnswer
  if (!doc || !sel || !answer) return
  library.addAnnotation(doc.id, {
    page: sel.page,
    x: sel.rect.x,
    y: sel.rect.y,
    w: sel.rect.w,
    h: sel.rect.h,
    type: 'note',
    color: '#e2b263',
    quote: sel.text,
    note: answer
  })
  ui.toast('已存为笔记')
  reader.view?.setAnnotations(reader.annotations)
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function format(text: string) {
  if (!text) return ''
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br />')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>')
}

watch(
  () => ai.messages.map((m) => m.content.length).join(','),
  async () => {
    await nextTick()
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
  }
)

void ai.loadConfig()
</script>