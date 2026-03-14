<script setup lang="ts">
import { ref, provide, onMounted } from 'vue'
import { useUIStore } from './stores/ui'
import { useGraphStore } from './stores/graph'
import { useEditorBridge } from './composables/useEditorBridge'
import AppMenu from './components/AppMenu.vue'
import AppSidebar from './components/AppSidebar.vue'
import ContainerPanel from './components/ContainerPanel.vue'
import StatusBar from './components/StatusBar.vue'
import DocumentModal from './components/DocumentModal.vue'

const ui = useUIStore()
const graph = useGraphStore()

const canvasHost = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const { editor, selectedNodeCount, init, resizeApp } = useEditorBridge(canvasHost)

provide('editor', editor)
provide('resizeApp', resizeApp)
provide('selectedNodeCount', selectedNodeCount)
provide('fileInput', fileInput)

onMounted(init)

async function onFileChange() {
  if (!fileInput.value?.files?.length) return
  const file = fileInput.value.files[0]
  try {
    if (editor.value) await graph.loadFromFile(file, editor.value)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON file.'
    window.alert(message)
  } finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}
</script>

<template>
  <div class="app-shell">
    <section class="canvas-shell">
      <AppMenu />
      <div class="canvas-host" ref="canvasHost"></div>
      <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="onFileChange" />
    </section>
    <div class="sidebar-backdrop" :class="{ open: ui.sidebarOpen }" @click="ui.closeSidebar()"></div>
    <ContainerPanel />
    <AppSidebar />
    <StatusBar />
    <DocumentModal />
  </div>
</template>
