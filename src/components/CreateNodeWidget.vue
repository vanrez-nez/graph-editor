<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { createElement, SquarePlus } from 'lucide'
import { BaseButton } from './ui'
import FloatingWidget from './FloatingWidget.vue'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import type { GraphEditor } from '../graph/editor'
import { useStatusHint } from '../composables/useStatusHint'

const squarePlusHtml = createElement(SquarePlus).outerHTML

const ui = useUIStore()
const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const createNodeHint = useStatusHint('Create node')

function handleCreateNode() {
  if (!editor.value) {
    return
  }

  graph.createNode(editor.value)
}
</script>

<template>
  <div class="create-node-widget-anchor" :class="{ 'sidebar-open': ui.sidebarOpen }">
    <FloatingWidget>
      <div class="create-node-controls">
        <BaseButton variant="ghost" class="create-node-button" v-on="createNodeHint" @click="handleCreateNode" aria-label="Create node">
          <span v-html="squarePlusHtml" />
          <span>Create Node</span>
        </BaseButton>
      </div>
    </FloatingWidget>
  </div>
</template>

<style scoped>
.create-node-widget-anchor {
  position: absolute;
  top: var(--space-lg);
  left: 50%;
  z-index: 6;
  opacity: 0.65;
  transform: translateX(-50%);
  transition: opacity var(--transition-fast);
}

.create-node-widget-anchor:hover {
  opacity: 1;
}

.create-node-widget-anchor.sidebar-open {
  display: none;
}

.create-node-controls {
  display: flex;
  gap: 0.15rem;
}

.create-node-button {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.35rem 0.55rem;
  font-size: 0.82rem;
  letter-spacing: 0.02em;
}

.create-node-button :deep(svg) {
  width: 16px;
  height: 16px;
  display: block;
}
</style>
