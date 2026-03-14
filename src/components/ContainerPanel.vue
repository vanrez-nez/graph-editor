<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { BaseButton } from './ui'
import DocumentDetails from './DocumentDetails.vue'
import NodeDetails from './NodeDetails.vue'
import ConnectionDetails from './ConnectionDetails.vue'

const ui = useUIStore()
const graph = useGraphStore()
const resizeApp = inject<() => void>('resizeApp')!

const toggleLabel = computed(() => ui.panelCollapsed ? '\u2039' : '\u203A')

const activePanel = computed(() => {
  const s = graph.graphStoreInstance
  if (s.selectedLink !== null) return 'connection'
  if (s.selectedNode !== null) return 'node'
  return 'document'
})

function toggle() {
  ui.togglePanel()
  setTimeout(resizeApp, 260)
}
</script>

<template>
  <aside class="container-panel" :class="{ collapsed: ui.panelCollapsed }">
    <BaseButton class="container-panel-toggle" @click="toggle">{{ toggleLabel }}</BaseButton>
    <div class="container-panel-content">
      <ConnectionDetails v-if="activePanel === 'connection'" />
      <NodeDetails v-else-if="activePanel === 'node'" />
      <DocumentDetails v-else />
    </div>
  </aside>
</template>
