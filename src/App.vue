<script setup lang="ts">
import { ref, provide, onMounted } from 'vue'
import { useUIStore } from './stores/ui'
import { useGraphStore } from './stores/graph'
import { useDocumentStore } from './stores/documents'
import { useEditorBridge } from './composables/useEditorBridge'
import AppMenu from './components/AppMenu.vue'
import ViewWidget from './components/ViewWidget.vue'
import EditWidget from './components/EditWidget.vue'
import CreateNodeWidget from './components/CreateNodeWidget.vue'
import AppSidebar from './components/AppSidebar.vue'
import ContainerPanel from './components/ContainerPanel.vue'
import NodeMenu from './components/NodeMenu.vue'
import SliceBar from './components/SliceBar.vue'
import StatusBar from './components/StatusBar.vue'
import DocumentModal from './components/DocumentModal.vue'
import RelationTypesModal from './components/RelationTypesModal.vue'
import ConfirmModal from './components/ConfirmModal.vue'
import ShortcutsModal from './components/ShortcutsModal.vue'
import LoadingOverlay from './components/LoadingOverlay.vue'
import { runBlockingOverlayTask } from './utils'

const ui = useUIStore()
const graph = useGraphStore()
const docs = useDocumentStore()

const canvasHost = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const {
  editor,
  init,
  resizeApp,
  nodeMenuOpen,
  nodeMenuX,
  nodeMenuY,
  nodeMenuNodeIndex,
  closeNodeMenu,
  closeSlice,
  sliceActive,
  sliceRootCount,
  sliceVisibleCount,
} = useEditorBridge(canvasHost)

provide('editor', editor)
provide('resizeApp', resizeApp)
provide('fileInput', fileInput)

onMounted(init)

function quickSave() {
  const name = graph.getStore().name.trim() || 'Untitled'
  const data = graph.getStore().cloneData()
  docs.saveDocument(name, data)
  graph.markClean()
}

async function doLoadFile(file: File) {
  try {
    await runBlockingOverlayTask(
      ui,
      'Loading File',
      'Parsing the document and preparing the graph.',
      async () => {
        if (editor.value) await graph.loadFromFile(file, editor.value)
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON file.'
    window.alert(message)
  } finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}

function onFileChange() {
  if (!fileInput.value?.files?.length) return
  const file = fileInput.value.files[0]
  if (graph.dirty) {
    ui.requestConfirmation({
      message: 'You have unsaved changes that will be lost.',
      onSave: () => { quickSave(); doLoadFile(file) },
      onDiscard: () => { doLoadFile(file) },
    })
    return
  }
  doLoadFile(file)
}
</script>

<template>
  <div class="app-shell">
    <section class="canvas-shell">
      <AppMenu />
      <EditWidget />
      <CreateNodeWidget />
      <ViewWidget />
      <div class="canvas-host" ref="canvasHost"></div>
      <SliceBar
        v-if="sliceActive"
        :root-count="sliceRootCount"
        :visible-count="sliceVisibleCount"
        @close="closeSlice"
      />
      <NodeMenu
        :open="nodeMenuOpen"
        :x="nodeMenuX"
        :y="nodeMenuY"
        :node-index="nodeMenuNodeIndex"
        @update:open="(value) => { if (!value) closeNodeMenu() }"
      />
      <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="onFileChange" />
    </section>
    <div class="sidebar-backdrop" :class="{ open: ui.sidebarOpen }" @click="ui.closeSidebar()"></div>
    <ContainerPanel />
    <AppSidebar />
    <StatusBar />
    <DocumentModal />
    <RelationTypesModal />
    <ShortcutsModal />
    <ConfirmModal />
    <LoadingOverlay />
  </div>
</template>

<style scoped>
.app-shell {
  display: contents;
}

.canvas-shell {
  position: relative;
  min-width: 0;
}

.canvas-host {
  width: 100%;
  height: 100%;
}

.sidebar-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9;
  background: var(--color-backdrop);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--transition-normal);
}

.sidebar-backdrop.open {
  opacity: 1;
  pointer-events: auto;
}
</style>
