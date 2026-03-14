import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'

export interface StatusFragment {
  text: string
  key?: string
}

export interface StatusSection {
  id: string
  fragments: StatusFragment[]
  position?: 'left' | 'right'
  priority?: number
}

export const useUIStore = defineStore('ui', () => {
  const sidebarOpen = ref(false)
  const panelCollapsed = ref(false)
  const connectionSourceNode = ref<number | null>(null)
  const documentModalOpen = ref(false)
  const relationTypesModalOpen = ref(false)
  const statusSections = shallowRef<StatusSection[]>([])
  const hintText = ref('')
  const hintGeneration = ref(0)

  function openSidebar() { sidebarOpen.value = true }
  function closeSidebar() { sidebarOpen.value = false }
  function togglePanel() { panelCollapsed.value = !panelCollapsed.value }
  function openDocumentModal() { documentModalOpen.value = true }
  function closeDocumentModal() { documentModalOpen.value = false }
  function openRelationTypesModal() { relationTypesModalOpen.value = true }
  function closeRelationTypesModal() { relationTypesModalOpen.value = false }

  function setStatusSection(key: string, section: Omit<StatusSection, 'id'>) {
    const entry = { ...section, id: key }
    statusSections.value = [
      ...statusSections.value.filter(s => s.id !== key),
      entry,
    ]
  }

  function clearStatusSection(key: string) {
    statusSections.value = statusSections.value.filter(s => s.id !== key)
  }

  function setHint(text: string): number {
    hintGeneration.value++
    hintText.value = text
    return hintGeneration.value
  }

  function clearHint(gen: number) {
    if (hintGeneration.value === gen) {
      hintText.value = ''
    }
  }

  return {
    sidebarOpen,
    panelCollapsed,
    connectionSourceNode,
    documentModalOpen,
    relationTypesModalOpen,
    statusSections,
    openSidebar,
    closeSidebar,
    togglePanel,
    openDocumentModal,
    closeDocumentModal,
    openRelationTypesModal,
    closeRelationTypesModal,
    setStatusSection,
    clearStatusSection,
    hintText,
    setHint,
    clearHint,
  }
})
