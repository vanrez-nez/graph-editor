<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { createElement, Trash2 } from 'lucide'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import { BaseButton, BaseInput, BaseTabs, BaseTextarea } from './ui'
import type { GraphEditor } from '../graph/editor'
import LinkRow from './LinkRow.vue'
import { runBlockingOverlayTask } from '../utils'

const graph = useGraphStore()
const ui = useUIStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const { selectedNodeIndex } = storeToRefs(graph)

const nodeIndex = computed(() => selectedNodeIndex.value!)
const activeStore = computed(() => editor.value?.getStore() ?? graph.getStore())
const node = computed(() => editor.value?.getNodeData(nodeIndex.value) ?? activeStore.value.nodes[nodeIndex.value])
const trashHtml = createElement(Trash2).outerHTML

function removeNode() {
  if (editor.value) graph.removeNode(editor.value)
}

async function openSlice() {
  if (!editor.value) {
    return
  }

  const targetNodeIndex = nodeIndex.value

  try {
    await runBlockingOverlayTask(
      ui,
      'Opening Slice',
      'Preparing a slice preview for the selected node.',
      () => editor.value!.openSliceInWorker([targetNodeIndex]),
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to open the slice.'
    window.alert(message)
  }
}

const nodeId = computed({
  get: () => node.value?.[0] ?? '',
  set: (val: string) => {
    const trimmed = val.trim()
    if (!trimmed || activeStore.value.hasNodeId(trimmed, nodeIndex.value)) return
    graph.snapshotField('node-id')
    if (editor.value?.sliceActive) {
      editor.value.updateSliceNodeDraft(nodeIndex.value, { id: trimmed })
      return
    }
    graph.updateNode(nodeIndex.value, { id: trimmed }, editor.value ?? undefined)
  },
})

const nodeTitle = computed({
  get: () => node.value?.[1] ?? '',
  set: (val: string) => {
    graph.snapshotField('title')
    if (editor.value?.sliceActive) {
      editor.value.updateSliceNodeDraft(nodeIndex.value, { title: val })
      return
    }
    graph.updateNode(nodeIndex.value, { title: val }, editor.value ?? undefined)
  },
})

const nodeDescription = computed({
  get: () => node.value?.[2] ?? '',
  set: (val: string) => {
    graph.snapshotField('description')
    if (editor.value?.sliceActive) {
      editor.value.updateSliceNodeDraft(nodeIndex.value, { description: val })
      return
    }
    graph.updateNode(nodeIndex.value, { description: val }, editor.value ?? undefined)
  },
})

const nodeIdInvalid = computed(() => {
  const val = node.value?.[0]?.trim()
  return !val || activeStore.value.hasNodeId(val, nodeIndex.value)
})

const outgoing = computed(() => activeStore.value.outgoing[nodeIndex.value] ?? [])
const incoming = computed(() => activeStore.value.incoming[nodeIndex.value] ?? [])

const connectionTabs = ['Outgoing', 'Incoming']
const activeConnectionTab = ref('Outgoing')
const activeLinks = computed(() =>
  activeConnectionTab.value === 'Outgoing' ? outgoing.value : incoming.value
)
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
      <BaseTextarea
        id="node-description"
        v-model="nodeDescription"
        rows="4"
        placeholder="Add a node description…"
      />
    </div>
    <div class="menu-divider"></div>
    <BaseButton @click="openSlice">Open Slice</BaseButton>
    <div class="menu-divider"></div>
    <BaseTabs v-model="activeConnectionTab" :tabs="connectionTabs" />
    <div class="list-section">
      <div class="link-list">
        <p v-if="!activeLinks.length" class="empty-state">No connections.</p>
        <LinkRow v-for="li in activeLinks" :key="li" :linkIndex="li" :direction="activeConnectionTab.toLowerCase()" />
      </div>
    </div>
    <div class="menu-divider"></div>
    <BaseButton variant="ghost" class="delete-node-btn" @click="removeNode"><span v-html="trashHtml" /> Delete Node</BaseButton>
  </section>
</template>

<style scoped>
@import '../styles/panel.css';

.panel h2 {
  font-size: 0.95rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.list-section {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.link-list {
  display: grid;
  grid-template-columns: auto 14px auto 14px 1fr auto;
  row-gap: 0.55rem;
}

.empty-state {
  grid-column: 1 / -1;
  color: var(--color-text-dim);
  font-size: 0.9rem;
}

.delete-node-btn {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--color-text-dim);
  font-size: 0.85rem;
  padding: 0.4rem 0.5rem;
}

.delete-node-btn:hover {
  color: var(--btn-critical-color);
}

.delete-node-btn :deep(svg) {
  width: 14px;
  height: 14px;
}
</style>
