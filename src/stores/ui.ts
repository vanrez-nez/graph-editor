import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useUIStore = defineStore('ui', () => {
  const sidebarOpen = ref(false)
  const panelCollapsed = ref(false)
  const connectionSourceNode = ref<number | null>(null)

  function openSidebar() { sidebarOpen.value = true }
  function closeSidebar() { sidebarOpen.value = false }
  function togglePanel() { panelCollapsed.value = !panelCollapsed.value }

  return {
    sidebarOpen,
    panelCollapsed,
    connectionSourceNode,
    openSidebar,
    closeSidebar,
    togglePanel,
  }
})
