import { Application } from 'pixi.js'
import { addFpsDisplay } from './components/fps'
import { createMenu } from './components/menu'
import { createSidebar } from './components/sidebar'
import { createContainerPanel } from './components/container-panel'
import { createDocumentDetails } from './components/document-details'
import { createNodeDetails } from './components/node-details'
import { createConnectionDetails } from './components/connection-details'
import { createElement, Trash2 } from 'lucide'
import { GraphEditor } from './graph/editor'
import { GraphStore, normalizeGraphData } from './graph/model'
import { UndoManager } from './graph/undo'
import { createSampleGraph } from './graph/sample'
import { debounce } from './utils'
import './style.css'

const root = document.getElementById('app')!
root.innerHTML = `
  <div class="app-shell">
    <section class="canvas-shell">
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

const containerPanel = createContainerPanel()
const containerContent = mustQuery<HTMLElement>(containerPanel, '.container-panel-content')
const nodeDetailsEl = createNodeDetails()
const connectionDetailsEl = createConnectionDetails()
const documentDetailsEl = createDocumentDetails()
appShell.appendChild(containerPanel)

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
const outgoingList = mustQuery<HTMLDivElement>(nodeDetailsEl, '[data-field="outgoing-list"]')
const incomingList = mustQuery<HTMLDivElement>(nodeDetailsEl, '[data-field="incoming-list"]')

// Connection details inputs (inside connectionDetailsEl)
const selectionRelationInput = mustQuery<HTMLInputElement>(connectionDetailsEl, '[data-field="selection-relation"]')
const relationDatalist = mustQuery<HTMLDataListElement>(connectionDetailsEl, '[data-field="relation-datalist"]')
const connectionChainDisplay = mustQuery<HTMLDivElement>(connectionDetailsEl, '[data-field="connection-chain"]')
const removeLinkButton = mustQuery<HTMLButtonElement>(connectionDetailsEl, '[data-action="remove-link"]')
const backToNodeButton = mustQuery<HTMLButtonElement>(connectionDetailsEl, '[data-action="back-to-node"]')
let connectionSourceNode: number | null = null

// Document details inputs (inside documentDetailsEl)
const docNameInput = mustQuery<HTMLInputElement>(documentDetailsEl, '[data-field="doc-name"]')
const docDescriptionInput = mustQuery<HTMLTextAreaElement>(documentDetailsEl, '[data-field="doc-description"]')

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

// Collapse toggle
mustQuery<HTMLButtonElement>(containerPanel, '[data-action="toggle-panel"]').addEventListener('click', () => {
  const collapsed = containerPanel.classList.toggle('collapsed')
  const toggle = mustQuery<HTMLButtonElement>(containerPanel, '[data-action="toggle-panel"]')
  toggle.textContent = collapsed ? '\u2039' : '\u203A'
  setTimeout(() => app.resize(), 260)
})

// Zoom buttons — scoped to documentDetailsEl
mustQuery<HTMLButtonElement>(documentDetailsEl, '[data-action="zoom-in"]').addEventListener('click', () => {
  editor.zoomIn()
})

mustQuery<HTMLButtonElement>(documentDetailsEl, '[data-action="zoom-out"]').addEventListener('click', () => {
  editor.zoomOut()
})

mustQuery<HTMLButtonElement>(documentDetailsEl, '[data-action="fit"]').addEventListener('click', () => {
  editor.fitToGraph()
})

snapToggle.addEventListener('change', () => {
  store.setSnap(snapToggle.checked, Number(snapSize.value))
})

snapSize.addEventListener('change', () => {
  store.setSnap(snapToggle.checked, Number(snapSize.value))
})

nodeIdInput.addEventListener('input', () => {
  const index = store.selectedNode
  if (index === null) {
    return
  }
  const value = nodeIdInput.value.trim()
  if (!value || store.hasNodeId(value, index)) {
    nodeIdInput.classList.add('invalid')
    return
  }
  nodeIdInput.classList.remove('invalid')
  if (lastSnapshotField !== 'node-id') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'node-id'
  }
  store.updateNode(index, { id: value })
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

docNameInput.addEventListener('input', () => {
  if (lastSnapshotField !== 'doc-name') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'doc-name'
  }
  store.name = docNameInput.value
})

docDescriptionInput.addEventListener('input', () => {
  if (lastSnapshotField !== 'doc-description') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'doc-description'
  }
  store.description = docDescriptionInput.value
})

selectionRelationInput.addEventListener('input', () => {
  const linkIndex = store.selectedLink
  if (linkIndex === null) {
    return
  }
  const value = selectionRelationInput.value.trim()
  if (!value) {
    selectionRelationInput.classList.add('invalid')
    return
  }
  selectionRelationInput.classList.remove('invalid')
  if (lastSnapshotField !== 'relation') {
    undoManager.snapshot(store.data)
    lastSnapshotField = 'relation'
  }
  const relIndex = store.ensureRelationType(value)
  store.links[linkIndex][1] = relIndex
  editor.rebuildEdges()
  refreshConnectionChain(linkIndex)
})

backToNodeButton.addEventListener('click', () => {
  if (connectionSourceNode !== null && connectionSourceNode < store.nodes.length) {
    store.setNodeSelection(connectionSourceNode)
    editor.refreshHighlights()
    syncFormFromStore()
  }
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
    showPanelSection(connectionDetailsEl)
    backToNodeButton.hidden = connectionSourceNode === null
    refreshConnectionDetails(linkIndex)
  } else if (nodeIndex !== null) {
    connectionSourceNode = null
    showPanelSection(nodeDetailsEl)
    refreshSelectedNodeForm(nodeIndex)
    refreshLinkLists(nodeIndex)
  } else {
    showPanelSection(documentDetailsEl)
    refreshDocumentForm()
  }

  refreshStatusBar()
}

function showPanelSection(section: HTMLElement) {
  if (containerContent.firstChild !== section) {
    containerContent.innerHTML = ''
    containerContent.appendChild(section)
  }
}

function refreshDocumentForm() {
  docNameInput.value = store.name
  docDescriptionInput.value = store.description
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

function refreshConnectionDetails(linkIndex: number) {
  const [, rel] = store.links[linkIndex]
  selectionRelationInput.value = store.getRelationLabel(rel)
  selectionRelationInput.classList.remove('invalid')
  refreshRelationDatalist()
  refreshConnectionChain(linkIndex)
}

function refreshRelationDatalist() {
  relationDatalist.innerHTML = ''
  for (const [label] of store.relationTypes) {
    const option = document.createElement('option')
    option.value = label
    relationDatalist.appendChild(option)
  }
}

function refreshConnectionChain(linkIndex: number) {
  const [from, rel, to] = store.links[linkIndex]
  const fromNode = store.nodes[from]
  const toNode = store.nodes[to]
  const relationLabel = store.getRelationLabel(rel)
  const relationColor = store.getRelationColor(rel)

  connectionChainDisplay.innerHTML = ''

  const row = document.createElement('div')
  row.className = 'link-row'

  const chain = document.createElement('div')
  chain.className = 'link-chain'

  const fromBox = document.createElement('span')
  fromBox.className = 'link-box link-box--entity'
  fromBox.textContent = fromNode[0]

  const wire1 = document.createElement('span')
  wire1.className = 'link-wire'

  const relBox = document.createElement('span')
  relBox.className = 'link-box link-box--rel link-box--slotted'
  relBox.style.color = relationColor
  relBox.style.setProperty('--slot-color', relationColor)
  relBox.style.borderColor = relationColor + '55'
  relBox.textContent = relationLabel

  const wire2 = document.createElement('span')
  wire2.className = 'link-wire'

  const toBox = document.createElement('span')
  toBox.className = 'link-box link-box--entity link-box--slotted'
  toBox.textContent = toNode[0]

  chain.append(fromBox, wire1, relBox, wire2, toBox)
  row.appendChild(chain)
  connectionChainDisplay.appendChild(row)
}

function refreshSelectedNodeForm(nodeIndex: number) {
  const [id, title, description] = store.nodes[nodeIndex]
  nodeIdInput.value = id
  nodeTitleInput.value = title
  nodeDescriptionInput.value = description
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
    const relationLabel = store.getRelationLabel(rel)
    const relationColor = store.getRelationColor(rel)

    const row = document.createElement('div')
    row.className = 'link-row'

    const chain = document.createElement('div')
    chain.className = 'link-chain'

    const otherId = direction === 'outgoing' ? toNode[0] : fromNode[0]

    const selfBox = document.createElement('span')
    selfBox.className = 'link-box link-box--self'
    selfBox.textContent = 'this'

    const wire1 = document.createElement('span')
    wire1.className = 'link-wire'

    const relBox = document.createElement('span')
    relBox.className = 'link-box link-box--rel'
    relBox.style.color = relationColor
    relBox.style.setProperty('--slot-color', relationColor)
    relBox.style.borderColor = relationColor + '55'
    relBox.textContent = relationLabel

    const wire2 = document.createElement('span')
    wire2.className = 'link-wire'

    const otherBox = document.createElement('span')
    otherBox.className = 'link-box link-box--entity'
    otherBox.textContent = otherId

    if (direction === 'outgoing') {
      // [this]---●[relation]---●[entity]
      relBox.classList.add('link-box--slotted')
      otherBox.classList.add('link-box--slotted')
      chain.append(selfBox, wire1, relBox, wire2, otherBox)
    } else {
      // [entity]---●[relation]---●[this]
      relBox.classList.add('link-box--slotted')
      selfBox.classList.add('link-box--slotted')
      chain.append(otherBox, wire1, relBox, wire2, selfBox)
    }

    const remove = document.createElement('button')
    remove.className = 'remove-btn'
    remove.appendChild(createElement(Trash2))
    remove.addEventListener('click', (e) => {
      e.stopPropagation()
      undoManager.snapshot(store.data)
      store.removeLink(linkIndex)
      editor.rebuildEdges()
      syncFormFromStore()
    })

    const debouncedHover = debounce(() => editor.setHoveredLink(linkIndex), 100)
    row.addEventListener('mouseenter', () => debouncedHover())
    row.addEventListener('mouseleave', () => {
      debouncedHover.cancel()
      editor.setHoveredLink(null)
    })
    row.addEventListener('click', () => {
      connectionSourceNode = store.selectedNode
      store.setLinkSelection(linkIndex)
      editor.refreshHighlights()
      syncFormFromStore()
    })
    row.style.cursor = 'pointer'

    row.appendChild(chain)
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
  const filename = currentStore.name.trim()
  anchor.download = filename ? `${filename}.json` : 'graph.json'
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
