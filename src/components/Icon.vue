<template>
  <svg
    class="icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="(d, i) in paths" :key="i" :d="d" />
    <circle v-for="(c, i) in circles" :key="`c${i}`" :cx="c[0]" :cy="c[1]" :r="c[2]" />
    <rect
      v-for="(r, i) in rects"
      :key="`r${i}`"
      :x="r[0]"
      :y="r[1]"
      :width="r[2]"
      :height="r[3]"
      :rx="r[4] || 1"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    name: string
    size?: number | string
    filled?: boolean
    strokeWidth?: number
  }>(),
  { size: 18, filled: false, strokeWidth: 1.7 }
)

const icons: Record<string, { d?: string[]; c?: number[][]; r?: number[][] }> = {
  folder: { d: ['M3 8a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L11.4 8H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'] },
  folderPlus: {
    d: [
      'M3 8a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L11.4 8H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
      'M12 11v5',
      'M9.5 13.5h5'
    ]
  },
  search: { d: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3'] },
  star: { d: ['M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z'] },
  book: {
    d: [
      'M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z',
      'M8 3v18',
      'M11 8h5'
    ]
  },
  chevronDown: { d: ['M6 9l6 6 6-6'] },
  chevronLeft: { d: ['M15 6l-6 6 6 6'] },
  chevronRight: { d: ['M9 6l6 6-6 6'] },
  arrowLeft: { d: ['M19 12H5', 'M11 19l-7-7 7-7'] },
  arrowRight: { d: ['M5 12h14', 'M13 5l7 7-7 7'] },
  x: { d: ['M18 6L6 18', 'M6 6l12 12'] },
  plus: { d: ['M12 5v14', 'M5 12h14'] },
  minus: { d: ['M5 12h14'] },
  moon: { d: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'] },
  sun: { d: ['M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4'], c: [[12, 12, 3.6]] },
  refresh: { d: ['M20.5 12a8.5 8.5 0 1 1-2.6-6.1', 'M21 3.5V9h-5.5'] },
  external: {
    d: [
      'M14 3h7v7',
      'M21 3l-9 9',
      'M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5'
    ]
  },
  trash: { d: ['M3.5 6.5h17', 'M9 6.5V4h6v2.5', 'M6 6.5l1 14h10l1-14'] },
  panel: { d: ['M3 4.5h18v15H3z', 'M15 4.5v15'] },
  grid: { r: [[3.5, 3.5, 7, 7], [13.5, 3.5, 7, 7], [3.5, 13.5, 7, 7], [13.5, 13.5, 7, 7]] },
  list: { d: ['M4 6.5h16', 'M4 12h16', 'M4 17.5h16'] },
  highlight: { d: ['M15.5 3.5l5 5L9.5 19.5H4.5v-5z', 'M4 21.5h16'] },
  underline: { d: ['M6.5 4v7a5.5 5.5 0 0 0 11 0V4', 'M4.5 21h15'] },
  emphasis: { d: ['M12 3.5l8.5 17h-17z'], c: [[12, 15, 1.2]] },
  note: { d: ['M21 14.5a2 2 0 0 1-2 2H8.5L4 20V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z', 'M8 8h8', 'M8 11.5h5'] },
  fitWidth: { d: ['M3 12h18', 'M7 8l-4 4 4 4', 'M17 8l4 4-4 4'] },
  fitPage: { d: ['M4.5 4.5h15v15h-15z', 'M9 9h6v6H9z'] },
  spread: { r: [[3, 4.5, 7.6, 15, 1], [13.4, 4.5, 7.6, 15, 1]] },
  focus: { d: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'] },
  quote: { d: ['M9 7H5.5A2.5 2.5 0 0 0 3 9.5V12h4.5A2.5 2.5 0 0 1 10 14.5V17H5.5A2.5 2.5 0 0 1 3 14.5', 'M21 7h-3.5A2.5 2.5 0 0 0 15 9.5V12h4.5A2.5 2.5 0 0 1 22 14.5V17h-4.5A2.5 2.5 0 0 1 15 14.5'] },
  check: { d: ['M4 12.5l5 5L20 6.5'] },
  pin: { d: ['M12 3.5l3 2.2 4.3-.6-1.4 4.1 2.1 3-4.3.7-2.2 3.1-2.2-3.1-4.3-.7 2.1-3-1.4-4.1 4.3.6z', 'M12 12.5V21'] },
  more: { c: [[5, 12, 1.1], [12, 12, 1.1], [19, 12, 1.1]] },
  bookOpen: { d: ['M12 6.5c-2-1.5-4.5-2-8-2v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2z', 'M12 6.5v13'] },
  settings: {
    d: ['M4 7h8', 'M17 7h3', 'M4 17h3', 'M12 17h8'],
    c: [[15, 7, 2.4], [9.5, 17, 2.4]]
  },
  sparkles: {
    d: [
      'M11 3.5l1.7 4.6 4.6 1.7-4.6 1.7L11 16.1 9.3 11.5 4.7 9.8l4.6-1.7z',
      'M18 14.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z'
    ]
  }
}

const paths = computed(() => icons[props.name]?.d || [])
const circles = computed(() => icons[props.name]?.c || [])
const rects = computed(() => icons[props.name]?.r || [])
</script>

<style scoped>
.icon {
  display: block;
  flex: none;
}
</style>