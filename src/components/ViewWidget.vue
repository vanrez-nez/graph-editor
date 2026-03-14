<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { BaseButton } from './ui'
import FloatingWidget from './FloatingWidget.vue'
import { createElement, ZoomOut, Maximize, ZoomIn } from 'lucide'
import type { GraphEditor } from '../graph/editor'
import { useStatusHint } from '../composables/useStatusHint'

const zoomOutHtml = createElement(ZoomOut).outerHTML
const maximizeHtml = createElement(Maximize).outerHTML
const zoomInHtml = createElement(ZoomIn).outerHTML

const editor = inject<Ref<GraphEditor | null>>('editor')!

const zoomOutHint = useStatusHint('Zoom out', 'zoom-out')
const fitHint = useStatusHint('Fit graph to view', 'fit-to-graph')
const zoomInHint = useStatusHint('Zoom in', 'zoom-in')
</script>

<template>
  <div class="view-widget-anchor">
    <FloatingWidget>
      <div class="view-controls">
        <BaseButton icon variant="ghost" v-on="zoomOutHint" @click="editor?.zoomOut()" aria-label="Zoom out"><span v-html="zoomOutHtml" /></BaseButton>
        <BaseButton icon variant="ghost" v-on="fitHint" @click="editor?.fitToGraph()" aria-label="Fit to view"><span v-html="maximizeHtml" /></BaseButton>
        <BaseButton icon variant="ghost" v-on="zoomInHint" @click="editor?.zoomIn()" aria-label="Zoom in"><span v-html="zoomInHtml" /></BaseButton>
      </div>
    </FloatingWidget>
  </div>
</template>

<style scoped>
.view-widget-anchor {
  position: absolute;
  top: var(--space-lg);
  right: var(--space-lg);
  z-index: 6;
  opacity: 0.65;
  transition: opacity var(--transition-fast);
}

.view-widget-anchor:hover {
  opacity: 1;
}

.view-controls {
  display: flex;
  gap: 0.15rem;
}

.view-controls button {
  min-width: 0;
  padding: 0.25rem;
}

.view-controls :deep(svg) {
  width: 16px;
  height: 16px;
  display: block;
}
</style>
