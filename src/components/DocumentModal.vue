<script setup lang="ts">
import { ref, inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { useDocumentStore } from '../stores/documents'
import { BaseButton, BaseInput } from './ui'
import { formatTimeAgo } from '../utils'
import type { GraphEditor } from '../graph/editor'

const ui = useUIStore()
const graph = useGraphStore()
const docs = useDocumentStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const newName = ref('')

function close() {
  ui.closeDocumentModal()
}

function handleSaveNew() {
  const name = newName.value.trim()
  if (!name) return
  const data = graph.getStore().cloneData()
  docs.saveDocument(name, data)
  newName.value = ''
}

function handleOpen(id: string) {
  const data = docs.loadDocument(id)
  if (editor.value) graph.loadData(data, editor.value)
  close()
}

function handleOverwrite(id: string) {
  const data = graph.getStore().cloneData()
  docs.overwriteDocument(id, data)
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
        <BaseButton class="modal-close" aria-label="Close" @click="close">&#10005;</BaseButton>
      </div>
      <div class="modal-save-row">
        <BaseInput
          v-model="newName"
          placeholder="Document name"
          @keydown.enter="handleSaveNew"
        />
        <BaseButton :disabled="!newName.trim()" @click="handleSaveNew">Save</BaseButton>
      </div>
      <div class="modal-doc-list">
        <div v-if="docs.sortedDocuments.length === 0" class="modal-empty">
          No saved documents.
        </div>
        <div v-for="doc in docs.sortedDocuments" :key="doc.id" class="modal-doc-row">
          <div class="modal-doc-info">
            <span class="modal-doc-name">{{ doc.name }}</span>
            <span class="modal-doc-time">{{ formatTimeAgo(doc.updatedAt) }}</span>
          </div>
          <div class="modal-doc-actions">
            <BaseButton @click="handleOpen(doc.id)">Open</BaseButton>
            <BaseButton @click="handleOverwrite(doc.id)">Overwrite</BaseButton>
            <BaseButton @click="handleDelete(doc.id)">Delete</BaseButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
