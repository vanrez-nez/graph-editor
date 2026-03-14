import { ref, type Ref, onBeforeUnmount } from 'vue'
import { Application } from 'pixi.js'
import { GraphEditor } from '../graph/editor'
import { addFpsDisplay } from '../components/fps'
import { useGraphStore } from '../stores/graph'

export function useEditorBridge(canvasHost: Ref<HTMLElement | null>) {
  const graphStore = useGraphStore()
  const editor = ref<GraphEditor | null>(null)
  const selectedNodeCount = ref(0)
  let app: Application | null = null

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
        selectedNodeCount.value = ed.selectedNodeCount
        graphStore.clearSnapshotField()
        graphStore.notify()
      },
      onGraphChange: () => {
        graphStore.notify()
      },
      onDeleteSelection: () => {
        graphStore.deleteSelection(ed)
      },
      onUndo: () => {
        graphStore.undo(ed)
      },
      onRedo: () => {
        graphStore.redo(ed)
      },
      onDragStart: () => {
        graphStore.snapshot()
      },
      onDragMove: () => {
        graphStore.notify()
      },
    })

    editor.value = ed
    selectedNodeCount.value = ed.selectedNodeCount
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

  return { editor, selectedNodeCount, init, resizeApp }
}
