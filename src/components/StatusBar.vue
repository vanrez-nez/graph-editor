<script setup lang="ts">
import { computed } from 'vue'
import { useUIStore } from '../stores/ui'

const ui = useUIStore()

const orderedSections = computed(() =>
  [...ui.statusSections].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
)
</script>

<template>
  <div class="status-bar">
    <div class="status-left">
      <template v-for="(section, si) in orderedSections" :key="section.id">
        <span v-if="si > 0" class="status-sep"> · </span>
        <template v-for="(frag, fi) in section.fragments" :key="fi">
          <span v-if="fi > 0" class="status-sep"> · </span>
          <span v-if="frag.key" class="status-shortcut">
            <span class="status-kbd">[{{ frag.key }}]</span> {{ frag.text }}
          </span>
          <span v-else>{{ frag.text }}</span>
        </template>
      </template>
    </div>
    <span class="status-hint" :class="{ visible: ui.hintText }">{{ ui.hintText }}</span>
  </div>
</template>

<style scoped>
.status-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 8;
  padding: var(--space-sm) var(--space-lg);
  font-size: var(--font-size-label);
  color: var(--color-text-muted);
  background: var(--color-glass-bg);
  backdrop-filter: blur(18px);
  border-top: 1px solid var(--border-glass);
  pointer-events: none;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.status-left {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.status-hint {
  white-space: nowrap;
  flex-shrink: 0;
  min-width: 8ch;
  max-width: 40ch;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-accent);
  opacity: 0;
  transform: translateX(6px);
  transition: opacity 0.3s ease, transform 0.3s ease, color 0.3s ease;
}

.status-hint.visible {
  opacity: 1;
  transform: translateX(0);
}

.status-kbd {
  color: var(--color-accent);
}

.status-sep {
  color: var(--color-text-dim);
}
</style>
