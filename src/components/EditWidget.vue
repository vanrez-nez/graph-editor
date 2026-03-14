<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { BaseButton } from './ui'
import FloatingWidget from './FloatingWidget.vue'
import { createElement, Undo2, Redo2, Copy, ClipboardPaste } from 'lucide'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import type { GraphEditor } from '../graph/editor'
import { useStatusHint } from '../composables/useStatusHint'

const undoHtml = createElement(Undo2).outerHTML
const redoHtml = createElement(Redo2).outerHTML
const copyHtml = createElement(Copy).outerHTML
const pasteHtml = createElement(ClipboardPaste).outerHTML

const ui = useUIStore()
const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

function handleUndo() {
  if (editor.value) graph.undo(editor.value)
}

function handleRedo() {
  if (editor.value) graph.redo(editor.value)
}

function handleCopy() {
  if (editor.value) graph.copySelection(editor.value.getSelectedNodeSet())
}

function handlePaste() {
  if (editor.value) graph.pasteClipboard(editor.value)
}

const undoHint = useStatusHint('Undo', 'undo')
const redoHint = useStatusHint('Redo', 'redo')
const copyHint = useStatusHint('Copy selection', 'copy')
const pasteHint = useStatusHint('Paste', 'paste')
</script>

<template>
  <div class="edit-widget-anchor" :class="{ 'sidebar-open': ui.sidebarOpen }">
    <FloatingWidget>
      <div class="edit-controls">
        <BaseButton icon variant="ghost" v-on="undoHint" @click="handleUndo" aria-label="Undo"><span v-html="undoHtml" /></BaseButton>
        <BaseButton icon variant="ghost" v-on="redoHint" @click="handleRedo" aria-label="Redo"><span v-html="redoHtml" /></BaseButton>
        <span class="edit-divider" />
        <BaseButton icon variant="ghost" v-on="copyHint" @click="handleCopy" aria-label="Copy"><span v-html="copyHtml" /></BaseButton>
        <BaseButton icon variant="ghost" v-on="pasteHint" @click="handlePaste" aria-label="Paste"><span v-html="pasteHtml" /></BaseButton>
      </div>
    </FloatingWidget>
  </div>
</template>

<style scoped>
.edit-widget-anchor {
  position: absolute;
  top: var(--space-lg);
  left: 4rem;
  z-index: 6;
  opacity: 0.65;
  transition: opacity var(--transition-fast);
}

.edit-widget-anchor:hover {
  opacity: 1;
}

.edit-widget-anchor.sidebar-open {
  display: none;
}

.edit-controls {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.edit-controls button {
  min-width: 0;
  padding: 0.25rem;
}

.edit-controls :deep(svg) {
  width: 16px;
  height: 16px;
  display: block;
}

.edit-divider {
  width: 1px;
  height: 14px;
  background: var(--color-divider);
  margin: 0 0.15rem;
}
</style>
