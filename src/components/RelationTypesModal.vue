<script setup lang="ts">
import { ref, computed, inject, type Ref } from 'vue'
import { DEFAULT_NEW_RELATION_COLOR } from '../constants/colors'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { BaseButton, BaseInput } from './ui'
import { createElement, Trash2 } from 'lucide'
import type { GraphEditor } from '../graph/editor'

const trashHtml = createElement(Trash2).outerHTML

const ui = useUIStore()
const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const newLabel = ref('')
const newColor = ref(DEFAULT_NEW_RELATION_COLOR)

const store = computed(() => graph.graphStoreInstance)

const relationRows = computed(() =>
  store.value.relationTypes.map(([label, color], index) => ({
    index,
    label,
    color,
    inUse: store.value.isRelationInUse(index),
    usageCount: store.value.links.filter(([, rel]) => rel === index).length,
  })),
)

function close() {
  ui.closeRelationTypesModal()
}

function addRelationType() {
  const label = newLabel.value.trim()
  if (!label) return
  if (editor.value) {
    graph.snapshot()
    store.value.ensureRelationType(label)
    const idx = store.value.relationTypes.length - 1
    if (newColor.value !== DEFAULT_NEW_RELATION_COLOR) {
      store.value.setRelationColor(idx, newColor.value)
    }
    editor.value.rebuildEdges()
    graph.notify()
  }
  newLabel.value = ''
  newColor.value = DEFAULT_NEW_RELATION_COLOR
}

function renameRelation(index: number, newLabel: string) {
  const trimmed = newLabel.trim()
  if (!trimmed || trimmed === store.value.relationTypes[index][0]) return
  try {
    if (editor.value) graph.renameRelationType(index, trimmed, editor.value)
  } catch {
    // duplicate or empty — ignore, value will revert on re-render
  }
}

function recolorRelation(index: number, color: string) {
  if (editor.value) graph.setRelationColor(index, color, editor.value)
}

function deleteRelation(index: number) {
  if (editor.value) graph.removeRelationType(index, editor.value)
}
</script>

<template>
  <div v-if="ui.relationTypesModalOpen" class="modal-backdrop" @click.self="close" @keydown.escape="close" tabindex="-1">
    <div class="modal-panel" @click.stop>
      <div class="modal-header">
        <h2>Relation Types</h2>
        <BaseButton icon variant="ghost" class="modal-close" aria-label="Close" @click="close">&#10005;</BaseButton>
      </div>
      <div class="modal-add-row">
        <input
          type="color"
          class="color-input"
          v-model="newColor"
          title="Color for new relation"
        />
        <BaseInput
          v-model="newLabel"
          placeholder="New relation type"
          @keydown.enter="addRelationType"
        />
        <BaseButton :disabled="!newLabel.trim()" @click="addRelationType">Add</BaseButton>
      </div>
      <div class="modal-list">
        <div v-if="relationRows.length === 0" class="modal-empty">
          No relation types defined.
        </div>
        <div v-for="row in relationRows" :key="row.index" class="rel-row">
          <input
            type="color"
            class="color-input"
            :value="row.color"
            @change="(e: Event) => recolorRelation(row.index, (e.target as HTMLInputElement).value)"
            title="Change color"
          />
          <input
            class="label-input"
            :value="row.label"
            @change="(e: Event) => renameRelation(row.index, (e.target as HTMLInputElement).value)"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
          />
          <span class="usage-badge" :title="`Used by ${row.usageCount} connection(s)`">{{ row.usageCount }}</span>
          <BaseButton
            icon
            variant="ghost"
            class="delete-btn"
            :disabled="row.inUse"
            :title="row.inUse ? 'Cannot delete: relation is in use' : 'Delete relation type'"
            @click="deleteRelation(row.index)"
          >
            <span v-html="trashHtml" />
          </BaseButton>
        </div>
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

.modal-add-row {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--color-divider);
}

.modal-add-row input[type="text"] {
  flex: 1;
  min-width: 0;
}

.modal-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 0.5rem;
}

.rel-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid var(--border-link-row);
  border-radius: var(--radius-lg);
  padding: 0.45rem 0.55rem;
  margin-bottom: 0.35rem;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.rel-row:hover {
  border-color: var(--border-hover);
  background: var(--color-hover-bg);
}

.color-input {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--border-input);
  border-radius: var(--radius-sm);
  background: none;
  cursor: pointer;
  flex-shrink: 0;
}

.color-input::-webkit-color-swatch-wrapper {
  padding: 2px;
}

.color-input::-webkit-color-swatch {
  border: none;
  border-radius: 2px;
}

.label-input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--color-transparent);
  background: var(--color-transparent);
  color: var(--color-text-bright);
  font: inherit;
  padding: 0.3rem 0.45rem;
  border-radius: var(--radius-sm);
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.label-input:hover {
  border-color: var(--border-input);
}

.label-input:focus {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
  outline: none;
}

.usage-badge {
  font-size: var(--font-size-label);
  color: var(--color-text-dim);
  background: var(--color-usage-badge-bg);
  border-radius: var(--radius-sm);
  padding: 0.15rem 0.4rem;
  min-width: 1.4rem;
  text-align: center;
  flex-shrink: 0;
}

.delete-btn {
  padding: 0.25rem;
  color: var(--color-text-dim);
}

.delete-btn:hover:not(:disabled) {
  color: var(--btn-critical-color);
}

.delete-btn :deep(svg) {
  width: 13px;
  height: 13px;
}

.modal-empty {
  color: var(--color-text-dim);
  font-size: 0.9rem;
  padding: 1rem;
  text-align: center;
}
</style>
