<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { createElement, Trash2 } from 'lucide'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import { BaseButton } from './ui'
import { debounce } from '../utils'
import type { GraphEditor } from '../graph/editor'
import LinkChain from './LinkChain.vue'

const props = defineProps<{
  linkIndex: number
  direction: 'outgoing' | 'incoming'
}>()

const graph = useGraphStore()
const ui = useUIStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const { selectedNodeIndex } = storeToRefs(graph)

const s = graph.getStore()
const link = s.links[props.linkIndex]
const fromNode = s.nodes[link[0]]
const toNode = s.nodes[link[2]]
const relationLabel = s.getRelationLabel(link[1])
const relationColor = s.getRelationColor(link[1])

const otherId = props.direction === 'outgoing' ? toNode[0] : fromNode[0]

const debouncedHover = debounce(() => editor.value?.setHoveredLink(props.linkIndex), 100)

function onMouseEnter() { debouncedHover() }
function onMouseLeave() {
  debouncedHover.cancel()
  editor.value?.setHoveredLink(null)
}

function onClick() {
  ui.connectionSourceNode = selectedNodeIndex.value
  editor.value?.selectLink(props.linkIndex)
  graph.clearSnapshotField()
}

function onRemove(e: Event) {
  e.stopPropagation()
  if (editor.value) graph.removeLinkByIndex(props.linkIndex, editor.value)
}
</script>

<template>
  <div class="link-row" style="cursor: pointer" @mouseenter="onMouseEnter" @mouseleave="onMouseLeave" @click="onClick">
    <LinkChain v-if="direction === 'outgoing'"
      fromLabel="this" :fromClass="'link-box--self'"
      :relationLabel="relationLabel" :relationColor="relationColor"
      :toLabel="otherId" :toClass="'link-box--entity'"
      :relSlotted="true" :toSlotted="true"
    />
    <LinkChain v-else
      :fromLabel="otherId" :fromClass="'link-box--entity'"
      :relationLabel="relationLabel" :relationColor="relationColor"
      toLabel="this" :toClass="'link-box--self'"
      :relSlotted="true" :toSlotted="true"
    />
    <BaseButton icon variant="ghost" class="remove-btn" @click="onRemove"><span v-html="createTrashIcon()" /></BaseButton>
  </div>
</template>

<script lang="ts">
function createTrashIcon() {
  const el = createElement(Trash2)
  return el.outerHTML
}
</script>

<style scoped>
.link-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  border: 1px solid var(--border-link-row);
  border-radius: var(--radius-lg);
  padding: 0.5rem 0.55rem;
  background: var(--color-link-row-bg);
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.link-row:hover {
  border-color: var(--border-hover);
  background: var(--color-hover-bg);
}

.remove-btn {
  padding: 0.25rem;
  color: var(--color-text-dim);
}

.remove-btn:hover {
  color: #e05a5a;
}

.remove-btn :deep(svg) {
  width: 13px;
  height: 13px;
}
</style>
