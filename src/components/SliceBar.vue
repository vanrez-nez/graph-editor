<script setup lang="ts">
import { computed } from 'vue'
import { createElement, X } from 'lucide'
import FloatingWidget from './FloatingWidget.vue'
import { BaseButton } from './ui'

const props = defineProps<{
  visibleCount: number
  rootCount: number
}>()

const emit = defineEmits<{
  close: []
}>()

const closeHtml = createElement(X).outerHTML
const summary = computed(() => {
  const rootLabel = props.rootCount === 1 ? '1 root' : `${props.rootCount} roots`
  const visibleLabel = props.visibleCount === 1 ? '1 node' : `${props.visibleCount} nodes`
  return `${rootLabel} · ${visibleLabel}`
})
</script>

<template>
  <div class="slice-bar-shell">
    <FloatingWidget class="slice-bar">
      <div class="slice-copy">
        <span class="slice-title">Slice Preview</span>
        <span class="slice-summary">{{ summary }}</span>
      </div>
      <BaseButton
        icon
        variant="ghost"
        aria-label="Close slice"
        class="slice-close"
        @click="emit('close')"
      >
        <span v-html="closeHtml" />
      </BaseButton>
    </FloatingWidget>
  </div>
</template>

<style scoped>
.slice-bar-shell {
  position: absolute;
  top: 0.9rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 6;
  pointer-events: none;
}

.slice-bar {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 240px;
  justify-content: space-between;
  pointer-events: auto;
}

.slice-copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.slice-title {
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.slice-summary {
  font-size: 0.83rem;
  color: var(--color-text-muted);
}

.slice-close {
  padding: 0.2rem;
}

.slice-close :deep(svg) {
  width: 15px;
  height: 15px;
}

@media (max-width: 720px) {
  .slice-bar-shell {
    top: 0.7rem;
    width: calc(100% - 1.4rem);
  }

  .slice-bar {
    min-width: 0;
    width: 100%;
  }
}
</style>
