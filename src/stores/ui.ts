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

interface BlockingOverlayState {
  title: string
  message: string
}

export const useUIStore = defineStore('ui', () => {
  const sidebarOpen = ref(false)
  const panelCollapsed = ref(false)
  const connectionSourceNode = ref<number | null>(null)
  const documentModalOpen = ref(false)
  const relationTypesModalOpen = ref(false)
  const shortcutsModalOpen = ref(false)
  const statusSections = shallowRef<StatusSection[]>([])
  const hintText = ref('')
  const hintGeneration = ref(0)

  // Confirmation modal
  const confirmModalOpen = ref(false)
  const pendingAction = shallowRef<{
    message: string
    onSave: () => void
    onDiscard: () => void
  } | null>(null)
  const blockingOverlay = ref<BlockingOverlayState | null>(null)

  function requestConfirmation(opts: { message: string; onSave: () => void; onDiscard: () => void }) {
    pendingAction.value = opts
    confirmModalOpen.value = true
  }

  function resolveConfirmation(choice: 'save' | 'discard' | 'cancel') {
    if (choice === 'save') pendingAction.value?.onSave()
    else if (choice === 'discard') pendingAction.value?.onDiscard()
    pendingAction.value = null
    confirmModalOpen.value = false
  }

  function closeConfirmModal() {
    resolveConfirmation('cancel')
  }

  function openSidebar() { sidebarOpen.value = true }
  function closeSidebar() { sidebarOpen.value = false }
  function togglePanel() { panelCollapsed.value = !panelCollapsed.value }
  function openDocumentModal() { documentModalOpen.value = true }
  function closeDocumentModal() { documentModalOpen.value = false }
  function openRelationTypesModal() { relationTypesModalOpen.value = true }
  function closeRelationTypesModal() { relationTypesModalOpen.value = false }
  function openShortcutsModal() { shortcutsModalOpen.value = true }
  function closeShortcutsModal() { shortcutsModalOpen.value = false }
  function showBlockingOverlay(title: string, message: string) {
    blockingOverlay.value = { title, message }
  }
  function hideBlockingOverlay() {
    blockingOverlay.value = null
  }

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
    shortcutsModalOpen,
    openShortcutsModal,
    closeShortcutsModal,
    blockingOverlay,
    showBlockingOverlay,
    hideBlockingOverlay,
    setStatusSection,
    clearStatusSection,
    hintText,
    setHint,
    clearHint,
    confirmModalOpen,
    pendingAction,
    requestConfirmation,
    resolveConfirmation,
    closeConfirmModal,
  }
})
