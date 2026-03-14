<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useGraphStore } from '../stores/graph'
import { BaseInput, BaseTextarea } from './ui'
import type { GraphEditor } from '../graph/editor'
import LinkRow from './LinkRow.vue'

const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const store = computed(() => graph.graphStoreInstance)
const nodeIndex = computed(() => store.value.selectedNode!)
const node = computed(() => store.value.nodes[nodeIndex.value])

const nodeId = computed({
  get: () => node.value?.[0] ?? '',
  set: (val: string) => {
    const trimmed = val.trim()
    if (!trimmed || store.value.hasNodeId(trimmed, nodeIndex.value)) return
    graph.snapshotField('node-id')
    graph.updateNode(nodeIndex.value, { id: trimmed }, editor.value ?? undefined)
  },
})

const nodeTitle = computed({
  get: () => node.value?.[1] ?? '',
  set: (val: string) => {
    graph.snapshotField('title')
    graph.updateNode(nodeIndex.value, { title: val }, editor.value ?? undefined)
  },
})

const nodeDescription = computed({
  get: () => node.value?.[2] ?? '',
  set: (val: string) => {
    graph.snapshotField('description')
    graph.updateNode(nodeIndex.value, { description: val }, editor.value ?? undefined)
  },
})

const nodeIdInvalid = computed(() => {
  const val = node.value?.[0]?.trim()
  return !val || store.value.hasNodeId(val, nodeIndex.value)
})

const outgoing = computed(() => store.value.outgoing[nodeIndex.value] ?? [])
const incoming = computed(() => store.value.incoming[nodeIndex.value] ?? [])
</script>

<template>
  <section class="panel">
    <h2>Node</h2>
    <div class="field">
      <label for="node-id">ID</label>
      <BaseInput id="node-id" v-model="nodeId" :invalid="nodeIdInvalid" />
    </div>
    <div class="field">
      <label for="node-title">Title</label>
      <BaseInput id="node-title" v-model="nodeTitle" />
    </div>
    <div class="field">
      <label for="node-description">Description</label>
      <BaseTextarea id="node-description" rows="6" v-model="nodeDescription" />
    </div>
    <div class="menu-divider"></div>
    <h2>Connections</h2>
    <div class="list-section">
      <h3>Outgoing</h3>
      <div class="link-list">
        <p v-if="!outgoing.length" class="empty-state">No connections.</p>
        <LinkRow v-for="li in outgoing" :key="li" :linkIndex="li" direction="outgoing" />
      </div>
    </div>
    <div class="list-section">
      <h3>Incoming</h3>
      <div class="link-list">
        <p v-if="!incoming.length" class="empty-state">No connections.</p>
        <LinkRow v-for="li in incoming" :key="li" :linkIndex="li" direction="incoming" />
      </div>
    </div>
  </section>
</template>
