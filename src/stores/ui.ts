import { defineStore } from 'pinia'

export interface Toast {
  id: number
  message: string
  type: 'info' | 'success' | 'error'
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    toasts: [] as Toast[],
    addSourceOpen: false,
    sidebarCollapsed: false,
    focusMode: false,
    helpOpen: false,
    toastSeq: 0
  }),
  actions: {
    toast(message: string, type: Toast['type'] = 'info', duration = 3200) {
      const id = (this.toastSeq += 1)
      this.toasts.push({ id, message, type })
      window.setTimeout(() => this.dismiss(id), duration)
    },
    dismiss(id: number) {
      this.toasts = this.toasts.filter((t) => t.id !== id)
    }
  }
})