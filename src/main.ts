import { Application } from 'pixi.js'
import { addFpsDisplay } from './components/fps'
import { createMenu } from './components/menu'
import { createSidebar } from './components/sidebar'
import { createFloatingPanel } from './components/floating-panel'
import { createNodeDetails } from './components/node-details'
import { createConnectionDetails } from './components/connection-details'
import { createElement, Trash2 } from 'lucide'
import { GraphEditor } from './graph/editor'
import { GraphStore, normalizeGraphData } from './graph/model'
import { UndoManager } from './graph/undo'
import { createSampleGraph } from './graph/sample'
import './style.css'

const root = document.getElementById('app')!
root.innerHTML = `
  <div class="app-shell">
    <section class="canvas-shell">
      <div class="zoom-controls">
        <button data-action="zoom-out">−</button>
        <button data-action="fit">Fit</button>
        <button data-action="zoom-in">+</button>
      </div>
      <div class="canvas-host" data-canvas-host></div>
      <input data-field="file-input" type="file" accept="application/json,.json" hidden />
    </section>
    <div class="sidebar-backdrop" data-field="sidebar-backdrop"></div>
    <div class="status-bar" data-field="status-bar"></div>
  </div>
`
const appShell = mustQuery<HTMLElement>(root, '.app-shell')
appShell.appendChild(createSidebar())

const canvasShell = mustQuery<HTMLElement>(root, '.canvas-shell')
canvasShell.prepend(createMenu())

const floatingPanel = createFloatingPanel()
const nodeDetailsEl = createNodeDetails()
const connectionDetailsEl = createConnectionDetails()
canvasShell.appendChild(floatingPanel)

const sidebar = mustQuery<HTMLElement>(root, '.sidebar')
const sidebarBackdrop = mustQuery<HTMLElement>(root, '[data-field="sidebar-backdrop"]')
const menuAnchor = mustQuery<HTMLElement>(root, '.menu-anchor')

function setSidebarOpen(open: boolean) {
  sidebar.classList.toggle('open', open)
  sidebarBackdrop.classList.toggle('open', open)
  menuAnchor.classList.toggle('sidebar-open', open)
}

const statusBar = mustQuery<HTMLElement>(root, '[data-field="status-bar"]')

sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false))


const app = new Application()
const canvasHost = mustQuery<HTMLElement>(root, '[data-canvas-host]')
await app.init({
  resizeTo: canvasHost,
  antialias: true,
  backgroundAlpha: 0,
})
canvasHost.appendChild(app.canvas)

addFpsDisplay(app)

let store = new GraphStore(createSampleGraph())
const undoManager = new UndoManager()
let lastSnapshotField: string | null = null

const editor = new GraphEditor(app, store, {
  onSelectionChange: () => {
    syncFormFromStore()
  },
  onGraphChange: () => {
    refreshStatusBar()
  },
  onDeleteSelection: () => {
    if (store.selectedLink !== null) {
      undoManager.snapshot(store.data)
      store.removeLink(store.selectedLink)
      editor.rebuildEdges()
      syncFormFromStore()
    } else if (store.selectedNode !== null) {
      undoManager.snapshot(store.data)
      store.removeNode(store.selectedNode)
      store.clearSelection()
      editor.rebuild()
      syncFormFromStore()
    }
  },
  onUndo: () => {
    const previous = undoManager.undo(store.data)
    if (previous) {
      store.restoreData(previous)
      editor.rebuild()
      syncFormFromStore()
    }
  },
  onRedo: () => {
    const next = undoManager.redo(store.data)
    if (next) {
      store.restoreData(next)
      editor.rebuild()
      syncFormFromStore()
    }
  },
  onDragStart: () => {
    undoManager.snapshot(store.data)
  },
  onDragMove: () => {
    refreshStatusBar()
  },
})

const fileInput = mustQuery<HTMLInputElement>(root, '[data-field="file-input"]')
const snapToggle = mustQuery<HTMLInputElement>(root, '[data-field="snap-on"]')
const snapSize = mustQuery<HTMLInputElement>(root, '[data-field="snap-size"]')

// Node details inputs (inside nodeDetailsEl)
const nodeIdInput = mustQuery<HTMLInputElement>(nodeDetailsEl, '[data-field="node-id"]')
const nodeTitleInput = mustQuery<HTMLInputElement>(nodeDetailsEl, '[data-field="node-title"]')
const nodeDescriptionInput = mustQuery<HTMLTextAreaElement>(nodeDetailsEl, '[data-field="node-description"]')
const targetNodeSelect = mustQuery<HTMLSelectElement>(nodeDetailsEl, '[data-field="target-node"]')
const relationTypeSelect = mustQuery<HTMLSelectElement>(nodeDetailsEl, '[data-field="relation-type"]')
const newRelationInput = mustQuery<HTMLInputElement>(nodeDetailsEl, '[data-field="new-relation"]')
const outgoingList = mustQuery<HTMLDivElement>(nodeDetailsEl, '[data-field="outgoing-list"]')
const incomingList = mustQuery<HTMLDivElement>(nodeDetailsEl, '[data-field="incoming-list"]')
const addLinkButton = mustQuery<HTMLButtonElement>(nodeDetailsEl, '[data-action="add-link"]')

// Connection details inputs (inside connectionDetailsEl)
const selectionRelationInput = mustQuery<HTMLInputElement>(connectionDetailsEl, '[data-field="selection-relation"]')
const selectionConnectionInput = mustQuery<HTMLInputElement>(connectionDetailsEl, '[data-field="selection-connection"]')
const removeLinkButton = mustQuery<HTMLButtonElement>(connectionDetailsEl, '[data-action="remove-link"]')

mustQuery<HTMLButtonElement>(root, '[data-action="sidebar-close"]').addEventListener('click', () => {
  setSidebarOpen(false)
})

mustQuery<HTMLButtonElement>(root, '[data-action="menu-toggle"]').addEventListener('click', (e) => {
  e.stopPropagation()
  setSidebarOpen(true)
})

mustQuery<HTMLButtonElement>(root, '[data-action="load"]').addEventListener('click', () => {
  setSidebarOpen(false)
  fileInput.click()
})

mustQuery<HTMLButtonElement>(root, '[data-action="save"]').addEventListener('click', () => {
  setSidebarOpen(false)
  downloadGraphJson(store)
})

mustQuery<HTMLButtonElement>(root, '[data-action="sample"]').addEventListener('click', () => {
  setSidebarOpen(false)
  store = new GraphStore(createSampleGraph())
  undoManager.clear()
  editor.setStore(store)
  syncFormFromStore()
})

mustQuery<HTMLButtonElement>(root, '[data-action="zoom-in"]').addEventListener('click', () => {
  editor.zoomIn()
})

mustQuery<HTMLButtonElement>(root, '[data-action="zoom-out"]').addEventListener('click', () => {
  editor.zoomOut()
})

mustQuery<HTMLButtonElement>(root, '[data-action="fit"]').addEventListener('click', () => {
  editor.fitToGraph()
})

snapToggle.addEventListener('change', () => {
  store.setSnap(snapToggle.checked, Number(snapSize.value))
})

snapSize.addEventListener('change', () => {
  store.setSnap(snapToggle.checked, Number(snapSize.value))
})

nodeTitleInput.addEventListener('input', () => {
  const index = store.selectedNode
  if (index === null) {
    return
  }
  if (lastSnapshotField !== 'title') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'title'
  }
  store.updateNode(index, { title: nodeTitleInput.value })
  editor.refreshNode(index)
  refreshNodeOptions()
})

nodeDescriptionInput.addEventListener('input', () => {
  const index = store.selectedNode
  if (index === null) {
    return
  }
  if (lastSnapshotField !== 'description') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'description'
  }
  store.updateNode(index, { description: nodeDescriptionInput.value })
  editor.refreshNode(index)
})

addLinkButton.addEventListener('click', () => {
  const sourceIndex = store.selectedNode
  if (sourceIndex === null) {
    return
  }

  if (!targetNodeSelect.value) {
    return
  }

  const targetIndex = Number(targetNodeSelect.value)
  const newRelation = newRelationInput.value.trim()
  const selectedRelation = relationTypeSelect.value
  if (!newRelation && !selectedRelation) {
    window.alert('Select or create a relation type first.')
    return
  }
  const relationIndex = newRelation
    ? store.ensureRelationType(newRelation)
    : Number(selectedRelation)

  undoManager.snapshot(store.data)
  store.addLink(sourceIndex, relationIndex, targetIndex)
  newRelationInput.value = ''
  editor.rebuildEdges()
  syncFormFromStore()
})

removeLinkButton.addEventListener('click', () => {
  const linkIndex = store.selectedLink
  if (linkIndex === null) {
    return
  }
  undoManager.snapshot(store.data)
  store.removeLink(linkIndex)
  editor.rebuildEdges()
  syncFormFromStore()
})

fileInput.addEventListener('change', async () => {
  const [file] = Array.from(fileInput.files ?? [])
  if (!file) {
    return
  }

  try {
    const text = await file.text()
    const nextStore = new GraphStore(normalizeGraphData(JSON.parse(text)))
    store = nextStore
    undoManager.clear()
    editor.setStore(store)
    syncFormFromStore()
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON file.'
    window.alert(message)
  } finally {
    fileInput.value = ''
  }
})

syncFormFromStore()

function syncFormFromStore() {
  lastSnapshotField = null
  snapToggle.checked = store.snapEnabled
  snapSize.value = String(store.snapSize)

  const nodeIndex = store.selectedNode
  const linkIndex = store.selectedLink

  if (linkIndex !== null) {
    // Link selected — show connection details
    swapPanelContent(connectionDetailsEl)
    floatingPanel.classList.add('visible')
    refreshConnectionDetails(linkIndex)
  } else if (nodeIndex !== null) {
    // Node selected — show node details
    swapPanelContent(nodeDetailsEl)
    floatingPanel.classList.add('visible')
    refreshNodeOptions()
    refreshRelationOptions()
    refreshSelectedNodeForm(nodeIndex)
    refreshLinkLists(nodeIndex)
  } else {
    // Nothing selected — hide panel
    floatingPanel.classList.remove('visible')
  }

  refreshStatusBar()
}

function refreshStatusBar() {
  const multiCount = editor.selectedNodeCount
  const nodeIndex = store.selectedNode
  const linkIndex = store.selectedLink

  if (multiCount > 1) {
    statusBar.textContent = `${multiCount} nodes selected`
    return
  }

  if (linkIndex !== null) {
    const [from, rel, to] = store.links[linkIndex]
    statusBar.textContent = `Connection: ${store.nodes[from][1]} —${store.getRelationLabel(rel)}→ ${store.nodes[to][1]}  ·  Del to remove`
    return
  }

  if (nodeIndex !== null) {
    const [, , , [x, y]] = store.nodes[nodeIndex]
    statusBar.textContent = `x: ${Math.round(x)}  y: ${Math.round(y)}  ·  Del to remove  ·  Double-click to focus`
    return
  }

  statusBar.textContent = `${store.nodes.length} nodes  ·  ${store.links.length} connections`
}

function swapPanelContent(content: HTMLElement) {
  if (floatingPanel.firstChild !== content) {
    floatingPanel.innerHTML = ''
    floatingPanel.appendChild(content)
  }
}

function refreshConnectionDetails(linkIndex: number) {
  const [from, rel, to] = store.links[linkIndex]
  selectionRelationInput.value = store.getRelationLabel(rel)
  selectionConnectionInput.value = `${store.nodes[from][1]} → ${store.nodes[to][1]}`
}

function refreshSelectedNodeForm(nodeIndex: number) {
  const [id, title, description] = store.nodes[nodeIndex]
  nodeIdInput.value = id
  nodeTitleInput.value = title
  nodeDescriptionInput.value = description
}

function refreshNodeOptions() {
  const selected = store.selectedNode
  const previousValue = targetNodeSelect.value

  targetNodeSelect.innerHTML = ''
  store.nodes.forEach(([id, title], index) => {
    if (index === selected) {
      return
    }

    const option = document.createElement('option')
    option.value = String(index)
    option.textContent = `${title} (${id})`
    targetNodeSelect.appendChild(option)
  })

  if (targetNodeSelect.options.length === 0) {
    const option = document.createElement('option')
    option.value = ''
    option.textContent = 'No target available'
    targetNodeSelect.appendChild(option)
  }

  targetNodeSelect.value =
    targetNodeSelect.querySelector(`option[value="${previousValue}"]`)?.getAttribute('value') ??
    targetNodeSelect.options[0]?.value ??
    ''
}

function refreshRelationOptions() {
  const previousValue = relationTypeSelect.value
  relationTypeSelect.innerHTML = ''

  store.relationTypes.forEach(([relation], index) => {
    const option = document.createElement('option')
    option.value = String(index)
    option.textContent = `${index}: ${relation}`
    relationTypeSelect.appendChild(option)
  })

  relationTypeSelect.value =
    relationTypeSelect.querySelector(`option[value="${previousValue}"]`)?.getAttribute('value') ??
    relationTypeSelect.options[0]?.value ??
    ''
}

function refreshLinkLists(nodeIndex: number) {
  outgoingList.innerHTML = ''
  incomingList.innerHTML = ''

  renderLinkList(outgoingList, store.outgoing[nodeIndex] ?? [], 'outgoing')
  renderLinkList(incomingList, store.incoming[nodeIndex] ?? [], 'incoming')
}

function renderLinkList(container: HTMLDivElement, linkIndexes: number[], direction: 'outgoing' | 'incoming') {
  if (!linkIndexes.length) {
    container.innerHTML = '<p class="empty-state">No connections.</p>'
    return
  }

  const fragment = document.createDocumentFragment()
  for (const linkIndex of linkIndexes) {
    const [from, rel, to] = store.links[linkIndex]
    const fromNode = store.nodes[from]
    const toNode = store.nodes[to]
    const relation = store.getRelationLabel(rel)

    const row = document.createElement('div')
    row.className = 'link-row'

    const label = document.createElement('div')
    label.className = 'link-label'
    label.textContent =
      direction === 'outgoing'
        ? `${fromNode[1]} - ${relation} -> ${toNode[1]}`
        : `${fromNode[1]} - ${relation} -> ${toNode[1]}`

    const remove = document.createElement('button')
    remove.className = 'remove-btn'
    remove.appendChild(createElement(Trash2))
    remove.addEventListener('click', () => {
      undoManager.snapshot(store.data)
      store.removeLink(linkIndex)
      editor.rebuildEdges()
      syncFormFromStore()
    })

    row.appendChild(label)
    row.appendChild(remove)
    fragment.appendChild(row)
  }

  container.appendChild(fragment)
}

function downloadGraphJson(currentStore: GraphStore) {
  const blob = new Blob([JSON.stringify(currentStore.cloneData(), null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'graph.json'
  anchor.click()
  URL.revokeObjectURL(url)
}

function mustQuery<T extends Element>(parent: ParentNode, selector: string) {
  const element = parent.querySelector(selector)
  if (!element) {
    throw new Error(`Missing element for selector: ${selector}`)
  }
  return element as T
}
