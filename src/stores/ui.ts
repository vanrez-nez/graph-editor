import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useUIStore = defineStore('ui', () => {
  const sidebarOpen = ref(false)
  const panelCollapsed = ref(false)
  const connectionSourceNode = ref<number | null>(null)
  const documentModalOpen = ref(false)

  function openSidebar() { sidebarOpen.value = true }
  function closeSidebar() { sidebarOpen.value = false }
  function togglePanel() { panelCollapsed.value = !panelCollapsed.value }
  function openDocumentModal() { documentModalOpen.value = true }
  function closeDocumentModal() { documentModalOpen.value = false }

  return {
    sidebarOpen,
    panelCollapsed,
    connectionSourceNode,
    documentModalOpen,
    openSidebar,
    closeSidebar,
    togglePanel,
    openDocumentModal,
    closeDocumentModal,
  }
})
