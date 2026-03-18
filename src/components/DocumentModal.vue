<script setup lang="ts">
import { ref, watch, inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { useDocumentStore } from '../stores/documents'
import { BaseButton, BaseInput } from './ui'
import { formatTimeAgo, runBlockingOverlayTask } from '../utils'
import { createElement, FolderOpen, Trash2 } from 'lucide'
import type { GraphEditor } from '../graph/editor'

const folderOpenHtml = createElement(FolderOpen).outerHTML
const trashHtml = createElement(Trash2).outerHTML

const ui = useUIStore()
const graph = useGraphStore()
const docs = useDocumentStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const newName = ref('')
const selectedDocId = ref<string | null>(null)
let suppressWatch = false

function setNameInput(value: string) {
  suppressWatch = true
  newName.value = value
  suppressWatch = false
}

function syncGraphName(value: string) {
  if (value !== graph.getStore().name) {
    graph.setName(value)
  }
}

watch(() => ui.documentModalOpen, (open) => {
  if (!open) {
    return
  }

  selectedDocId.value = null
  setNameInput(graph.getStore().name)
}, { flush: 'sync' })

watch(() => graph.graphStoreInstance.name, (value) => {
  if (!ui.documentModalOpen || suppressWatch || selectedDocId.value !== null || newName.value === value) {
    return
  }

  setNameInput(value)
}, { flush: 'sync' })

// Typing in the input clears selection and keeps the graph name in sync for quick-save flows.
watch(newName, (value) => {
  if (suppressWatch) return
  if (selectedDocId.value) selectedDocId.value = null
  syncGraphName(value)
}, { flush: 'sync' })

function selectDoc(id: string, name: string) {
  if (selectedDocId.value === id) {
    selectedDocId.value = null
    setNameInput(graph.getStore().name)
  } else {
    selectedDocId.value = id
    setNameInput(name)
  }
}

function close() {
  ui.closeDocumentModal()
}

function quickSave() {
  const name = graph.getStore().name.trim() || 'Untitled'
  const data = graph.getStore().cloneData()
  docs.saveDocument(name, data)
  graph.markClean()
}

function handleSave() {
  const name = newName.value.trim()
  if (!name) return
  syncGraphName(name)

  if (selectedDocId.value) {
    handleOverwrite(selectedDocId.value, name)
    selectedDocId.value = null
    setNameInput(name)
    return
  }
  const data = graph.getStore().cloneData()
  docs.saveDocument(name, data)
  graph.markClean()
  setNameInput(name)
}

async function proceedOpen(id: string) {
  try {
    await runBlockingOverlayTask(
      ui,
      'Opening Document',
      'Loading the saved graph and rebuilding the scene.',
      async () => {
        const { data, warnings } = await docs.loadDocument(id)
        if (warnings.length > 0) {
          window.alert(warnings.join('\n'))
        }
        if (editor.value) graph.loadData(data, editor.value)
        close()
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to open document.'
    window.alert(message)
  }
}

function handleOpen(id: string) {
  if (graph.dirty) {
    ui.requestConfirmation({
      message: 'You have unsaved changes that will be lost.',
      onSave: () => { quickSave(); void proceedOpen(id) },
      onDiscard: () => { void proceedOpen(id) },
    })
    return
  }
  void proceedOpen(id)
}

function handleOverwrite(id: string, newName?: string) {
  const data = graph.getStore().cloneData()
  docs.overwriteDocument(id, data, newName)
  graph.markClean()
}

function handleDelete(id: string) {
  docs.deleteDocument(id)
}
</script>

<template>
  <div v-if="ui.documentModalOpen" class="modal-backdrop" @click.self="close" @keydown.escape="close" tabindex="-1">
    <div class="modal-panel" @click.stop>
      <div class="modal-header">
        <h2>Documents</h2>
        <BaseButton icon variant="ghost" class="modal-close" aria-label="Close" @click="close">&#10005;</BaseButton>
      </div>
      <div class="modal-save-row">
        <BaseInput
          v-model="newName"
          placeholder="Document name"
          @keydown.enter="handleSave"
        />
        <BaseButton
          :disabled="!newName.trim()"
          :variant="selectedDocId ? 'critical' : 'normal'"
          @click="handleSave"
        >{{ selectedDocId ? 'Overwrite' : 'Save' }}</BaseButton>
      </div>
      <div class="modal-doc-list">
        <div v-if="docs.sortedDocuments.length === 0" class="modal-empty">
          No saved documents.
        </div>
        <div
          v-for="doc in docs.sortedDocuments"
          :key="doc.id"
          :class="['modal-doc-row', { selected: selectedDocId === doc.id }]"
          @click="selectDoc(doc.id, doc.name)"
        >
          <div class="modal-doc-info">
            <span class="modal-doc-name">{{ doc.name }}</span>
            <span class="modal-doc-time">{{ formatTimeAgo(doc.updatedAt) }}</span>
          </div>
          <div class="modal-doc-actions">
            <BaseButton icon variant="ghost" class="doc-open-btn" aria-label="Open" @click.stop="handleOpen(doc.id)">
              <span v-html="folderOpenHtml" />
            </BaseButton>
            <BaseButton icon variant="ghost" class="doc-delete-btn" aria-label="Delete" @click.stop="handleDelete(doc.id)">
              <span v-html="trashHtml" />
            </BaseButton>
          </div>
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
  width: 480px;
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

.modal-save-row {
  display: flex;
  gap: 0.35rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--color-divider);
}

.modal-save-row input {
  flex: 1;
  min-width: 0;
}

.modal-doc-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 0.5rem;
}

.modal-doc-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid var(--border-link-row);
  border-radius: var(--radius-lg);
  padding: 0.55rem 0.65rem;
  margin-bottom: 0.35rem;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.modal-doc-row:hover {
  border-color: var(--border-hover);
  background: var(--color-hover-bg);
}

.modal-doc-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.modal-doc-name {
  color: var(--color-text-bright);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.modal-doc-time {
  color: var(--color-text-dim);
  font-size: var(--font-size-label);
}

.modal-doc-actions {
  display: flex;
  gap: 0.25rem;
  flex-shrink: 0;
}

.modal-doc-row.selected {
  border-color: var(--color-accent);
}

.doc-open-btn :deep(svg),
.doc-delete-btn :deep(svg) {
  width: 14px;
  height: 14px;
}

.doc-open-btn:hover {
  color: var(--color-accent);
}

.doc-delete-btn:hover {
  color: var(--btn-critical-color);
}

.modal-empty {
  color: var(--color-text-dim);
  font-size: 0.9rem;
  padding: 1rem;
  text-align: center;
}
</style>
