<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { BaseButton, BaseInput } from './ui'
import type { GraphEditor } from '../graph/editor'

const ui = useUIStore()
const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const fileInput = inject<Ref<HTMLInputElement | null>>('fileInput')!

const snapEnabled = computed({
  get: () => graph.getStore().snapEnabled,
  set: (val: boolean) => graph.setSnap(val, graph.getStore().snapSize),
})

const snapSize = computed({
  get: () => graph.getStore().snapSize,
  set: (val: number) => graph.setSnap(graph.getStore().snapEnabled, val),
})

function handleLoad() {
  ui.closeSidebar()
  fileInput.value?.click()
}

function handleSave() {
  ui.closeSidebar()
  graph.saveToFile()
}

function handleSample() {
  ui.closeSidebar()
  if (editor.value) graph.loadSample(editor.value)
}

function handleDocuments() {
  ui.closeSidebar()
  ui.openDocumentModal()
}
</script>

<template>
  <aside class="sidebar" :class="{ open: ui.sidebarOpen }">
    <BaseButton class="sidebar-close" aria-label="Close sidebar" @click="ui.closeSidebar()">&#8249;</BaseButton>
    <div class="panel">
      <div class="sidebar-actions">
        <BaseButton @click="handleLoad">Load JSON</BaseButton>
        <BaseButton @click="handleSave">Save JSON</BaseButton>
        <BaseButton @click="handleDocuments">Documents</BaseButton>
        <BaseButton @click="handleSample">Sample Graph</BaseButton>
      </div>
      <div class="menu-divider"></div>
      <label class="menu-snap-row">
        <BaseInput type="checkbox" v-model="snapEnabled" /> Snap to grid
      </label>
      <div class="menu-snap-size">
        <label>Grid size</label>
        <BaseInput type="number" min="1" step="1" v-model.number="snapSize" />
      </div>
    </div>
  </aside>
</template>
