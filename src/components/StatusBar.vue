<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useGraphStore } from '../stores/graph'

const graph = useGraphStore()
const selectedNodeCount = inject<Ref<number>>('selectedNodeCount')!

const statusText = computed(() => {
  const s = graph.graphStoreInstance
  const multiCount = selectedNodeCount.value

  if (multiCount > 1) {
    return `${multiCount} nodes selected`
  }

  const linkIndex = s.selectedLink
  if (linkIndex !== null) {
    const [from, rel, to] = s.links[linkIndex]
    return `Connection: ${s.nodes[from][1]} —${s.getRelationLabel(rel)}→ ${s.nodes[to][1]}  ·  Del to remove`
  }

  const nodeIndex = s.selectedNode
  if (nodeIndex !== null) {
    const [, , , [x, y]] = s.nodes[nodeIndex]
    return `x: ${Math.round(x)}  y: ${Math.round(y)}  ·  Del to remove  ·  Double-click to focus`
  }

  return `${s.nodes.length} nodes  ·  ${s.links.length} connections`
})
</script>

<template>
  <div class="status-bar">{{ statusText }}</div>
</template>
