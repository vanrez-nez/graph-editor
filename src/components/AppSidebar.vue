<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { useUIStore } from '../stores/ui'
import { useGraphStore } from '../stores/graph'
import { useDocumentStore } from '../stores/documents'
import { BaseButton, MenuItem } from './ui'
import { createElement, FilePlus2, Upload, Download, Files, Keyboard, X } from 'lucide'
import type { GraphEditor } from '../graph/editor'

const newDocumentHtml = createElement(FilePlus2).outerHTML
const uploadHtml = createElement(Upload).outerHTML
const downloadHtml = createElement(Download).outerHTML
const filesHtml = createElement(Files).outerHTML
const keyboardHtml = createElement(Keyboard).outerHTML
const xHtml = createElement(X).outerHTML

const ui = useUIStore()
const graph = useGraphStore()
const docs = useDocumentStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const fileInput = inject<Ref<HTMLInputElement | null>>('fileInput')!

function quickSave() {
  const name = graph.getStore().name.trim() || 'Untitled'
  const data = graph.getStore().cloneData()
  docs.saveDocument(name, data)
  graph.markClean()
}

function proceedNewDocument() {
  if (!editor.value) return
  graph.newDocument(editor.value)
}

function handleNewDocument() {
  ui.closeSidebar()

  if (graph.dirty) {
    ui.requestConfirmation({
      message: 'Discard unsaved changes and create a new document?',
      onSave: () => { quickSave(); proceedNewDocument() },
      onDiscard: () => { proceedNewDocument() },
    })
    return
  }

  proceedNewDocument()
}

function handleLoad() {
  ui.closeSidebar()
  fileInput.value?.click()
}

function handleSave() {
  ui.closeSidebar()
  graph.saveToFile()
}

function handleDocuments() {
  ui.closeSidebar()
  ui.openDocumentModal()
}

function handleShortcuts() {
  ui.closeSidebar()
  ui.openShortcutsModal()
}

declare const __APP_VERSION__: string
const appVersion = __APP_VERSION__
</script>

<template>
  <aside class="sidebar" :class="{ open: ui.sidebarOpen }">
    <div class="sidebar-header">
      <h2>Node Graph Editor</h2>
      <BaseButton icon variant="ghost" class="sidebar-close" aria-label="Close sidebar" @click="ui.closeSidebar()">
        <span v-html="xHtml" />
      </BaseButton>
    </div>
    <div class="sidebar-actions">
      <MenuItem :icon-html="newDocumentHtml" @click="handleNewDocument">New document</MenuItem>
      <MenuItem :icon-html="filesHtml" @click="handleDocuments">Documents…</MenuItem>
      <MenuItem :icon-html="uploadHtml" @click="handleLoad">Load JSON…</MenuItem>
      <MenuItem :icon-html="downloadHtml" @click="handleSave">Save JSON…</MenuItem>
      <MenuItem :icon-html="keyboardHtml" @click="handleShortcuts">Keyboard Shortcuts…</MenuItem>
    </div>
    <div class="sidebar-footer">v{{ appVersion }}</div>
  </aside>
</template>

<style scoped>
.sidebar {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: var(--sidebar-width);
  z-index: 10;
  overflow: auto;
  padding: 0;
  display: flex;
  flex-direction: column;
  background:
    linear-gradient(180deg, var(--sidebar-bg-top), var(--sidebar-bg-bottom)),
    var(--sidebar-bg-solid);
  border-right: 1px solid var(--border-glass);
  transform: translateX(-100%);
  transition: transform var(--transition-normal);
}

.sidebar.open {
  transform: translateX(0);
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-md) var(--space-md) var(--space-md) var(--space-lg);
  border-bottom: 1px solid var(--color-divider);
  background: var(--sidebar-header-overlay);
}

.sidebar-header h2 {
  font-size: 0.95rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.sidebar-close {
  width: 2rem;
  height: 2rem;
  padding: 0;
  border-radius: var(--radius-sm);
}

.sidebar-close :deep(svg) {
  width: 16px;
  height: 16px;
}

.sidebar-actions {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: var(--space-sm);
  background: var(--sidebar-actions-overlay);
  flex: 1;
}

.sidebar-footer {
  padding: var(--space-sm) var(--space-lg);
  font-size: var(--font-size-label);
  color: var(--color-text-dim);
  border-top: 1px solid var(--color-divider);
}

@media (max-width: 480px) {
  .sidebar {
    width: 100%;
  }
}
</style>
