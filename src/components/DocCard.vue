<template>
  <article :id="`card-${doc.id}`" class="doc-card" @click="$emit('open', doc)">
    <div class="doc-cover">
      <div class="cover-fallback">
        <span class="cover-spine" />
        <span class="cover-kicker">{{ doc.group || 'PDF' }}</span>
        <span class="cover-title">{{ doc.name }}</span>
      </div>
      <img v-if="thumb" :src="thumb" alt="" :class="{ loaded: loaded }" @load="loaded = true" />
      <button
        class="doc-star"
        :class="{ on: doc.favorite }"
        :title="doc.favorite ? '取消收藏' : '收藏'"
        @click.stop="$emit('star', doc)"
      >
        <Icon name="star" :size="14" :filled="doc.favorite" />
      </button>
      <div v-if="percent > 0" class="doc-progress">
        <i :style="{ width: `${percent * 100}%` }" />
      </div>
    </div>

    <div class="doc-info">
      <h3 class="doc-title">{{ doc.name }}</h3>
      <div class="doc-sub">
        <span>{{ formatSize(doc.size) }}</span>
        <span class="dot" />
        <span>{{ doc.pageCount ? `${doc.pageCount} 页` : "未打开" }}</span>
        <template v-if="doc.annotations.length">
          <span class="doc-badge">{{ doc.annotations.length }} 批注</span>
        </template>
        <template v-else-if="doc.progress">
          <span class="doc-badge">{{ Math.round(percent * 100) }}%</span>
        </template>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PdfDoc } from '../types'
import { formatSize } from '../api'
import { getThumb, loadThumb } from '../pdf/thumbnails'
import Icon from './Icon.vue'

const props = defineProps<{ doc: PdfDoc }>()
defineEmits<{ open: [PdfDoc]; star: [PdfDoc] }>()

const thumb = ref(getThumb(props.doc.path) || '')
const loaded = ref(false)
const percent = computed(() => props.doc.progress?.percent || 0)

let observer: IntersectionObserver | null = null

onMounted(() => {
  if (thumb.value) {
    loaded.value = true
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer?.disconnect()
        observer = null
        loadThumb(props.doc.path, props.doc.mtime)
          .then((url) => {
            thumb.value = url
          })
          .catch(() => {})
      }
    },
    { rootMargin: '240px' }
  )
  const card = document.getElementById(`card-${props.doc.id}`)
  if (card) observer.observe(card)
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>