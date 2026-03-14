<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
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
</script>

<template>
  <aside class="sidebar" :class="{ open: ui.sidebarOpen }">
    <button class="sidebar-close" aria-label="Close sidebar" @click="ui.closeSidebar()">&#8249;</button>
    <div class="panel">
      <div class="sidebar-actions">
        <button @click="handleLoad">Load JSON</button>
        <button @click="handleSave">Save JSON</button>
        <button @click="handleSample">Sample Graph</button>
      </div>
      <div class="menu-divider"></div>
      <label class="menu-snap-row">
        <input type="checkbox" v-model="snapEnabled" /> Snap to grid
      </label>
      <div class="menu-snap-size">
        <label>Grid size</label>
        <input type="number" min="1" step="1" v-model.number="snapSize" />
      </div>
    </div>
  </aside>
</template>
