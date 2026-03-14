import { ref, type Ref, onBeforeUnmount } from 'vue'
import { Application } from 'pixi.js'
import { GraphEditor } from '../graph/editor'
import { addFpsDisplay } from '../components/fps'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'

export function useEditorBridge(canvasHost: Ref<HTMLElement | null>) {
  const graphStore = useGraphStore()
  const ui = useUIStore()
  const editor = ref<GraphEditor | null>(null)
  let app: Application | null = null

  function updateSelectionStatus(ed: GraphEditor) {
    const s = graphStore.getStore()
    const count = ed.selectedNodeCount

    if (count > 1) {
      ui.setStatusSection('selection', {
        fragments: [{ text: `${count} nodes selected` }],
      })
      return
    }

    if (s.selectedLink !== null) {
      const [from, rel, to] = s.links[s.selectedLink]
      ui.setStatusSection('selection', {
        fragments: [
          { text: `Connection: ${s.nodes[from][1]} —${s.getRelationLabel(rel)}→ ${s.nodes[to][1]}` },
          { text: 'remove', key: 'Del' },
        ],
      })
      return
    }

    if (s.selectedNode !== null) {
      const [, , , [x, y]] = s.nodes[s.selectedNode]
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
    const s = graphStore.getStore()
    ui.setStatusSection('graph-summary', {
      fragments: [{ text: `${s.nodes.length} nodes · ${s.links.length} connections` }],
      priority: 10,
    })
  }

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
    const ed = new GraphEditor(app, store, {
      onSelectionChange: () => {
        graphStore.clearSnapshotField()
        graphStore.notify()
        updateSelectionStatus(ed)
      },
      onGraphChange: () => {
        graphStore.notify()
        updateGraphSummary()
      },
      onDeleteSelection: () => {
        graphStore.deleteSelection(ed)
        updateSelectionStatus(ed)
        updateGraphSummary()
      },
      onUndo: () => {
        graphStore.undo(ed)
        updateSelectionStatus(ed)
        updateGraphSummary()
      },
      onRedo: () => {
        graphStore.redo(ed)
        updateSelectionStatus(ed)
        updateGraphSummary()
      },
      onCopy: () => {
        graphStore.copySelection(ed.getSelectedNodeSet())
      },
      onPaste: () => {
        graphStore.pasteClipboard(ed)
        updateGraphSummary()
      },
      onDragStart: () => {
        graphStore.snapshot()
      },
      onDragMove: () => {
        graphStore.notify()
        updateSelectionStatus(ed)
      },
    })

    editor.value = ed
    updateGraphSummary()
  }

  function resizeApp() {
    if (app) app.resize()
  }

  onBeforeUnmount(() => {
    if (app) {
      app.destroy(true)
      app = null
    }
  })

  return { editor, init, resizeApp }
}
