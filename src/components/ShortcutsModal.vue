<script setup lang="ts">
import { computed } from 'vue'
import { useUIStore } from '../stores/ui'
import { BaseButton } from './ui'
import { shortcuts } from '../shortcuts/shortcuts'

const ui = useUIStore()

const categoryOrder = ['edit', 'view', 'navigation', 'selection'] as const
const categoryLabels: Record<string, string> = {
  edit: 'Edit',
  view: 'View',
  navigation: 'Navigation',
  selection: 'Selection',
}

const grouped = computed(() => {
  const filtered = shortcuts.filter(s => s.id !== 'redo-alt')
  return categoryOrder
    .map(cat => ({
      key: cat,
      label: categoryLabels[cat],
      items: filtered.filter(s => s.category === cat),
    }))
    .filter(g => g.items.length > 0)
})

function close() {
  ui.closeShortcutsModal()
}
</script>

<template>
  <div v-if="ui.shortcutsModalOpen" class="modal-backdrop" @click.self="close" @keydown.escape="close" tabindex="-1">
    <div class="modal-panel" @click.stop>
      <div class="modal-header">
        <h2>Keyboard Shortcuts</h2>
        <BaseButton icon variant="ghost" class="modal-close" aria-label="Close" @click="close">&#10005;</BaseButton>
      </div>
      <div class="modal-body">
        <section v-for="group in grouped" :key="group.key" class="shortcut-group">
          <h3 class="group-heading">{{ group.label }}</h3>
          <div v-for="item in group.items" :key="item.id" class="shortcut-row">
            <span class="shortcut-label">{{ item.label }}</span>
            <kbd class="shortcut-key">{{ item.displayKey }}</kbd>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 11;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--modal-backdrop-strong);
}

.modal-panel {
  width: 420px;
  max-width: calc(100vw - 2rem);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  background: var(--color-panel-bg);
  backdrop-filter: blur(18px);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-xl);
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem;
  border-bottom: 1px solid var(--color-divider);
}

.modal-header h2 {
  font-size: 0.95rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.modal-close {
  width: 2rem;
  height: 2rem;
  padding: 0;
  font-size: 1.2rem;
  color: var(--color-text-muted);
  border-radius: var(--radius-sm);
}

.modal-body {
  overflow-y: auto;
  padding: 0.75rem 1rem 1rem;
}

.shortcut-group + .shortcut-group {
  margin-top: 0.75rem;
}

.group-heading {
  font-size: var(--font-size-label);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-text-dim);
  margin-bottom: 0.4rem;
}

.shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.35rem 0;
}

.shortcut-label {
  color: var(--color-text-bright);
  font-size: 0.875rem;
}

.shortcut-key {
  font-family: inherit;
  font-size: 0.75rem;
  padding: 0.15rem 0.45rem;
  border-radius: var(--radius-sm);
  background: var(--color-shortcut-key-bg);
  border: 1px solid var(--color-shortcut-key-border);
  color: var(--color-text-muted);
}
</style>
