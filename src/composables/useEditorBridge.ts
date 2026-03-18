import { ref, type Ref, onBeforeUnmount } from 'vue'
import { Application } from 'pixi.js'
import { GraphEditor } from '../graph/editor'
import { addFpsDisplay } from '../components/fps'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import { useShortcuts } from './useShortcuts'
import type { ShortcutActions } from '../shortcuts/types'
import { runBlockingOverlayTask } from '../utils'

export function useEditorBridge(canvasHost: Ref<HTMLElement | null>) {
  const graphStore = useGraphStore()
  const ui = useUIStore()
  const editor = ref<GraphEditor | null>(null)
  const nodeMenuOpen = ref(false)
  const nodeMenuX = ref(0)
  const nodeMenuY = ref(0)
  const nodeMenuNodeIndex = ref<number | null>(null)
  const sliceActive = ref(false)
  const sliceRootCount = ref(0)
  const sliceVisibleCount = ref(0)
  let app: Application | null = null

  function closeNodeMenu() {
    nodeMenuOpen.value = false
    nodeMenuNodeIndex.value = null
  }

  function closeSlice() {
    if (!editor.value) {
      return
    }

    const ed = editor.value
    void runBlockingOverlayTask(
      ui,
      'Restoring Slice',
      'Applying slice changes back to the document.',
      async () => {
        const changed = await ed.closeSliceInWorker()
        graphStore.syncEditorSelection(ed.getSelectionState())
        updateSelectionStatus(ed)
        if (changed) {
          graphStore.notify()
          updateGraphSummary()
        }
      },
    ).catch((error) => {
      const message = error instanceof Error ? error.message : 'Failed to restore the slice.'
      window.alert(message)
    })
  }

  function updateSelectionStatus(ed: GraphEditor) {
    const s = ed.getStore()
    const selection = ed.getSelectionState()
    const count = selection.selectedNodeCount
    graphStore.syncEditorSelection(selection)

    if (count > 1) {
      ui.setStatusSection('selection', {
        fragments: [{ text: `${count} nodes selected` }],
      })
      return
    }

    if (selection.selectedLinkIndex !== null) {
      const [from, rel, to] = s.links[selection.selectedLinkIndex]
      ui.setStatusSection('selection', {
        fragments: [
          { text: `Connection: ${s.nodes[from][1]} —${s.getRelationLabel(rel)}→ ${s.nodes[to][1]}` },
          { text: 'remove', key: 'Del' },
        ],
      })
      return
    }

    if (selection.selectedNodeIndex !== null) {
      const [, , , [x, y]] = s.nodes[selection.selectedNodeIndex]
      ui.setStatusSection('selection', {
        fragments: [
          { text: `x: ${Math.round(x)}  y: ${Math.round(y)}` },
          { text: 'remove', key: 'Del' },
          { text: 'focus', key: 'Dbl-click' },
        ],
      })
      return
    }

    ui.clearStatusSection('selection')
  }

  function updateGraphSummary() {
    const s = editor.value?.getStore() ?? graphStore.getStore()
    ui.setStatusSection('graph-summary', {
      fragments: [{ text: `${s.nodes.length} nodes · ${s.links.length} connections` }],
      priority: 10,
    })
  }

  function shouldUseBlockingOverlayForSelection(count: number) {
    return count >= 120
  }

  async function runBlockingGraphTask(title: string, message: string, task: () => void) {
    await runBlockingOverlayTask(ui, title, message, task)
  }

  const actions: ShortcutActions = {
    'undo': {
      onPress: () => {
        if (!editor.value) return
        graphStore.undo(editor.value)
        updateSelectionStatus(editor.value)
        updateGraphSummary()
      },
    },
    'redo': {
      onPress: () => {
        if (!editor.value) return
        graphStore.redo(editor.value)
        updateSelectionStatus(editor.value)
        updateGraphSummary()
      },
    },
    'redo-alt': {
      onPress: () => {
        if (!editor.value) return
        graphStore.redo(editor.value)
        updateSelectionStatus(editor.value)
        updateGraphSummary()
      },
    },
    'copy': {
      onPress: () => {
        if (!editor.value) return
        graphStore.copySelection(editor.value.getSelectedNodeSet())
      },
    },
    'paste': {
      onPress: () => {
        if (!editor.value) return
        graphStore.pasteClipboard(editor.value)
        updateGraphSummary()
      },
    },
    'delete': {
      onPress: () => {
        if (!editor.value) return
        const ed = editor.value
        const selectedCount = ed.getSelectedNodeSet().size
        if (!shouldUseBlockingOverlayForSelection(selectedCount)) {
          graphStore.deleteSelection(ed)
          updateSelectionStatus(ed)
          updateGraphSummary()
          return
        }

        void runBlockingGraphTask(
          'Deleting Selection',
          `Removing ${selectedCount} nodes and rebuilding the graph.`,
          () => {
            graphStore.deleteSelection(ed)
            updateSelectionStatus(ed)
            updateGraphSummary()
          },
        )
      },
    },
    'pan': {
      onHold: () => editor.value?.setSpacePressed(true),
      onRelease: () => editor.value?.setSpacePressed(false),
    },
    'fit-to-graph': {
      onPress: () => editor.value?.fitToGraph(),
    },
    'zoom-in': {
      onPress: () => editor.value?.zoomIn(),
    },
    'zoom-out': {
      onPress: () => editor.value?.zoomOut(),
    },
    'toggle-panel': {
      onPress: () => ui.togglePanel(),
    },
    'clear-selection': {
      onPress: () => {
        editor.value?.clearSelection()
      },
    },
    'select-all': {
      onPress: () => {
        if (!editor.value) return
        const ed = editor.value
        const nodeCount = ed.getStore().nodes.length
        if (!shouldUseBlockingOverlayForSelection(nodeCount)) {
          ed.selectAllNodes()
          updateSelectionStatus(ed)
          return
        }

        void runBlockingGraphTask(
          'Selecting Nodes',
          `Selecting ${nodeCount} nodes.`,
          () => {
            ed.selectAllNodes()
            updateSelectionStatus(ed)
          },
        )
      },
    },
  }

  useShortcuts(actions, {
    isEnabled: (shortcut) => {
      if (
        ui.sidebarOpen ||
        ui.documentModalOpen ||
        ui.relationTypesModalOpen ||
        ui.shortcutsModalOpen ||
        ui.confirmModalOpen ||
        ui.blockingOverlay
      ) {
        return false
      }

      return editor.value?.allowsShortcut(shortcut.id) ?? false
    },
  })

  async function init() {
    if (!canvasHost.value) return

    app = new Application()
    await app.init({
      resizeTo: canvasHost.value,
      antialias: true,
      backgroundAlpha: 0,
    })
    canvasHost.value.appendChild(app.canvas)
    addFpsDisplay(app)

    const store = graphStore.getStore()
    const callbacks = {
      onSelectionChange: (selection) => {
        const activeEditor = editor.value
        if (!activeEditor) {
          return
        }
        closeNodeMenu()
        graphStore.clearSnapshotField()
        graphStore.syncEditorSelection(selection)
        updateSelectionStatus(activeEditor)
      },
      onGraphChange: () => {
        closeNodeMenu()
        graphStore.notify()
        updateGraphSummary()
      },
      onStoreChange: () => {
        const activeEditor = editor.value
        if (!activeEditor) {
          return
        }
        closeNodeMenu()
        graphStore.syncEditorSelection(activeEditor.getSelectionState())
        updateSelectionStatus(activeEditor)
        updateGraphSummary()
      },
      onSliceChange: ({ active, rootCount, visibleCount }) => {
        closeNodeMenu()
        sliceActive.value = active
        sliceRootCount.value = rootCount
        sliceVisibleCount.value = visibleCount
      },
      onNodeContextMenu: ({ nodeIndex, clientX, clientY }) => {
        nodeMenuNodeIndex.value = nodeIndex
        nodeMenuX.value = clientX
        nodeMenuY.value = clientY
        nodeMenuOpen.value = true
      },
      onDragStart: () => {
        graphStore.snapshot()
      },
      onDragMove: () => {
        const activeEditor = editor.value
        if (!activeEditor) {
          return
        }
        graphStore.notify()
        updateSelectionStatus(activeEditor)
      },
    }

    const activeEditor = new GraphEditor(app, store, callbacks)

    editor.value = activeEditor
    graphStore.syncEditorSelection(activeEditor.getSelectionState())
    updateSelectionStatus(activeEditor)
    updateGraphSummary()
  }

  function resizeApp() {
    if (app) app.resize()
  }

  onBeforeUnmount(() => {
    if (editor.value) {
      editor.value.destroy()
      editor.value = null
    }
    if (app) {
      app.destroy(true)
      app = null
    }
    sliceActive.value = false
    sliceRootCount.value = 0
    sliceVisibleCount.value = 0
  })

  return {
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
  }
}
