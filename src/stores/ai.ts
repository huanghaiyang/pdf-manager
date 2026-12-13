import { defineStore } from 'pinia'
import type { Rect } from '../types'

export type AiTask = 'explain' | 'translate' | 'summary' | 'chat'

export interface AiMessage {
  role: 'user' | 'assistant'
  content: string
  task?: AiTask
  at: number
}

export interface AiSelection {
  text: string
  page: number
  rect: Rect
  book: string
}

const TASK_LABEL: Record<AiTask, string> = {
  explain: '解释这段文字',
  translate: '翻译这段文字',
  summary: '总结这段文字',
  chat: ''
}

export const useAiStore = defineStore('ai', {
  state: () => ({
    configLoaded: false,
    configured: false,
    baseURL: '',
    model: '',
    keyTail: '',
    saving: false,
    selection: null as AiSelection | null,
    messages: [] as AiMessage[],
    running: false,
    error: '',
    controller: null as AbortController | null
  }),

  getters: {
    hasSelection: (state) => !!state.selection?.text,
    lastAnswer(state): string {
      for (let i = state.messages.length - 1; i >= 0; i -= 1) {
        if (state.messages[i].role === 'assistant') return state.messages[i].content
      }
      return ''
    }
  },

  actions: {
    async loadConfig(force = false) {
      if (this.configLoaded && !force) return
      try {
        const res = await fetch('/api/ai/config')
        const data = await res.json()
        this.baseURL = data.baseURL || ''
        this.model = data.model || ''
        this.configured = !!data.configured
        this.keyTail = data.keyTail || ''
      } catch {
        this.configured = false
      } finally {
        this.configLoaded = true
      }
    },

    async saveConfig(payload: { baseURL: string; model: string; apiKey?: string; clearKey?: boolean }) {
      this.saving = true
      this.error = ''
      try {
        const res = await fetch('/api/ai/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || '保存失败')
        this.baseURL = data.baseURL
        this.model = data.model
        this.configured = !!data.configured
        this.keyTail = data.keyTail || ''
        return true
      } catch (err: any) {
        this.error = err?.message || '保存失败'
        return false
      } finally {
        this.saving = false
      }
    },

    setSelection(selection: AiSelection | null) {
      if (this.running) this.stop()
      this.selection = selection
      if (selection) {
        this.messages = []
        this.error = ''
      }
    },

    clearSelection() {
      this.selection = null
      this.messages = []
      this.error = ''
      this.stop()
    },

    stop() {
      this.controller?.abort()
      this.controller = null
      this.running = false
    },

    async ask(task: AiTask, question = '') {
      if (this.running) this.stop()
      if (!this.selection) return
      if (!this.configLoaded) await this.loadConfig()
      if (!this.configured) {
        this.error = '还没有配置模型，请先填写 Base URL、模型名与 API Key'
        return
      }
      const sel = this.selection
      const label = question.trim() || TASK_LABEL[task] || '继续追问'
      const history = this.messages
        .filter((m) => m.content.trim())
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }))

      this.messages.push({ role: 'user', content: label, task, at: Date.now() })
      this.messages.push({ role: 'assistant', content: '', task, at: Date.now() })
      const answerIndex = this.messages.length - 1

      this.running = true
      this.error = ''
      const controller = new AbortController()
      this.controller = controller

      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task,
            text: sel.text,
            question: task === 'chat' ? question : '',
            book: sel.book,
            page: sel.page,
            history
          }),
          signal: controller.signal
        })
        if (!res.ok) {
          const data = await res.json().catch(() => null)
          if (data?.code === 'NO_KEY') this.configured = false
          throw new Error(data?.error || `请求失败 (${res.status})`)
        }
        if (!res.body) throw new Error('当前浏览器不支持流式响应')

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() || ''
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '))
            if (!line) continue
            let data: any
            try {
              data = JSON.parse(line.slice(6))
            } catch {
              continue
            }
            if (data.delta) {
              const msg = this.messages[answerIndex]
              if (msg) msg.content += data.delta
            }
            if (data.type === 'error' && data.error) {
              this.error = data.error
              const msg = this.messages[answerIndex]
              if (msg && !msg.content) msg.content = `调用失败：${data.error}`
            }
          }
        }
      } catch (err: any) {
        const msg = this.messages[answerIndex]
        if (err?.name === 'AbortError') {
          if (msg && !msg.content) msg.content = '（已停止）'
        } else {
          this.error = err?.message || '模型调用失败'
          if (msg && !msg.content) msg.content = `调用失败：${this.error}`
        }
      } finally {
        if (this.controller === controller) {
          this.running = false
          this.controller = null
        }
      }
    }
  }
})