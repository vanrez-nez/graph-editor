<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useGraphStore } from '../stores/graph'
import type { GraphEditor } from '../graph/editor'

const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const docName = computed({
  get: () => graph.graphStoreInstance.name,
  set: (val: string) => graph.setName(val),
})

const docDescription = computed({
  get: () => graph.graphStoreInstance.description,
  set: (val: string) => graph.setDescription(val),
})
</script>

<template>
  <section class="panel">
    <h2>Document</h2>
    <div class="field">
      <label for="doc-name">Name</label>
      <input id="doc-name" type="text" placeholder="Untitled" v-model="docName" />
    </div>
    <div class="field">
      <label for="doc-description">Description</label>
      <textarea id="doc-description" rows="3" placeholder="Add a description…" v-model="docDescription"></textarea>
    </div>
    <div class="menu-divider"></div>
    <h2>View</h2>
    <div class="view-controls">
      <button @click="editor?.zoomOut()">−</button>
      <button @click="editor?.fitToGraph()">Fit</button>
      <button @click="editor?.zoomIn()">+</button>
    </div>
  </section>
</template>
