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
    <BaseButton icon class="container-panel-toggle" @click="toggle">{{ toggleLabel }}</BaseButton>
    <div class="container-panel-content">
      <ConnectionDetails v-if="activePanel === 'connection'" />
      <NodeDetails v-else-if="activePanel === 'node'" />
      <DocumentDetails v-else />
    </div>
  </aside>
</template>

<style scoped>
.container-panel {
  position: relative;
  width: var(--container-panel-width);
  height: 100vh;
  border-left: 1px solid var(--border-glass);
  background: var(--color-panel-bg);
  overflow: hidden;
  transition: margin-right var(--transition-normal);
}

.container-panel.collapsed {
  margin-right: calc(-1 * var(--container-panel-width));
}

.container-panel-toggle {
  position: absolute;
  top: 50%;
  left: 0;
  transform: translate(-100%, -50%);
  z-index: 7;
  padding: 0.6rem 0.3rem;
  font-size: 1.1rem;
  line-height: 1;
  color: var(--color-text-muted);
  background: var(--color-panel-bg);
  border: 1px solid var(--border-glass);
  border-right: none;
  cursor: pointer;
}

.container-panel-toggle:hover {
  color: var(--color-text-bright);
  border-color: var(--border-hover);
}

.container-panel-content {
  height: 100%;
  overflow-y: auto;
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

@media (max-width: 480px) {
  .container-panel {
    position: fixed;
    right: 0;
    top: 0;
    width: 100%;
    z-index: 8;
  }
}
</style>
