import { Application } from 'pixi.js'
import { addFpsDisplay } from './components/fps'
import { GraphEditor } from './graph/editor'
import { GraphStore, normalizeGraphData } from './graph/model'
import { createSampleGraph } from './graph/sample'
import './style.css'

const root = document.getElementById('app')!
root.innerHTML = `
  <div class="app-shell">
    <section class="canvas-shell">
      <div class="toolbar">
        <div class="toolbar-group">
          <button data-action="load">Load JSON</button>
          <button data-action="save">Save JSON</button>
          <button data-action="sample">Sample</button>
        </div>
        <div class="toolbar-group">
          <button data-action="zoom-out">-</button>
          <button data-action="zoom-in">+</button>
          <button data-action="fit">Fit</button>
        </div>
        <div class="toolbar-group toolbar-snap">
          <label>
            <input data-field="snap-on" type="checkbox" />
            Snap
          </label>
          <input data-field="snap-size" type="number" min="1" step="1" />
        </div>
      </div>
      <div class="canvas-host" data-canvas-host></div>
      <input data-field="file-input" type="file" accept="application/json,.json" hidden />
    </section>
    <aside class="sidebar">
      <section class="panel">
        <h2>Selection</h2>
        <div class="field">
          <label for="selection-kind">Type</label>
          <input id="selection-kind" data-field="selection-kind" type="text" disabled />
        </div>
        <div class="field">
          <label for="selection-relation">Relation</label>
          <input id="selection-relation" data-field="selection-relation" type="text" disabled />
        </div>
        <div class="field">
          <label for="selection-connection">Connection</label>
          <input id="selection-connection" data-field="selection-connection" type="text" disabled />
        </div>
        <div class="field">
          <label for="node-id">Node</label>
          <input id="node-id" data-field="node-id" type="text" disabled />
        </div>
        <div class="field">
          <label for="node-title">Title</label>
          <input id="node-title" data-field="node-title" type="text" />
        </div>
        <div class="field">
          <label for="node-description">Description</label>
          <textarea id="node-description" data-field="node-description" rows="6"></textarea>
        </div>
      </section>
      <section class="panel">
        <h2>Connections</h2>
        <div class="field">
          <label for="target-node">Target node</label>
          <select id="target-node" data-field="target-node"></select>
        </div>
        <div class="field">
          <label for="relation-type">Relation type</label>
          <select id="relation-type" data-field="relation-type"></select>
        </div>
        <div class="field">
          <label for="new-relation">New relation label</label>
          <input id="new-relation" data-field="new-relation" type="text" placeholder="depends_on" />
        </div>
        <button class="wide-button" data-action="add-link">Add outgoing connection</button>
        <div class="list-section">
          <h3>Outgoing</h3>
          <div class="link-list" data-field="outgoing-list"></div>
        </div>
        <div class="list-section">
          <h3>Incoming</h3>
          <div class="link-list" data-field="incoming-list"></div>
        </div>
      </section>
    </aside>
  </div>
`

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

const editor = new GraphEditor(app, store, {
  onSelectionChange: () => {
    syncFormFromStore()
  },
})

const fileInput = mustQuery<HTMLInputElement>(root, '[data-field="file-input"]')
const snapToggle = mustQuery<HTMLInputElement>(root, '[data-field="snap-on"]')
const snapSize = mustQuery<HTMLInputElement>(root, '[data-field="snap-size"]')
const selectionKindInput = mustQuery<HTMLInputElement>(root, '[data-field="selection-kind"]')
const selectionRelationInput = mustQuery<HTMLInputElement>(root, '[data-field="selection-relation"]')
const selectionConnectionInput = mustQuery<HTMLInputElement>(root, '[data-field="selection-connection"]')
const nodeIdInput = mustQuery<HTMLInputElement>(root, '[data-field="node-id"]')
const nodeTitleInput = mustQuery<HTMLInputElement>(root, '[data-field="node-title"]')
const nodeDescriptionInput = mustQuery<HTMLTextAreaElement>(root, '[data-field="node-description"]')
const targetNodeSelect = mustQuery<HTMLSelectElement>(root, '[data-field="target-node"]')
const relationTypeSelect = mustQuery<HTMLSelectElement>(root, '[data-field="relation-type"]')
const newRelationInput = mustQuery<HTMLInputElement>(root, '[data-field="new-relation"]')
const outgoingList = mustQuery<HTMLDivElement>(root, '[data-field="outgoing-list"]')
const incomingList = mustQuery<HTMLDivElement>(root, '[data-field="incoming-list"]')
const addLinkButton = mustQuery<HTMLButtonElement>(root, '[data-action="add-link"]')

mustQuery<HTMLButtonElement>(root, '[data-action="load"]').addEventListener('click', () => {
  fileInput.click()
})

mustQuery<HTMLButtonElement>(root, '[data-action="save"]').addEventListener('click', () => {
  downloadGraphJson(store)
})

mustQuery<HTMLButtonElement>(root, '[data-action="sample"]').addEventListener('click', () => {
  store = new GraphStore(createSampleGraph())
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
  store.updateNode(index, { title: nodeTitleInput.value })
  editor.refreshNode(index)
  refreshNodeOptions()
})

nodeDescriptionInput.addEventListener('input', () => {
  const index = store.selectedNode
  if (index === null) {
    return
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

  store.addLink(sourceIndex, relationIndex, targetIndex)
  newRelationInput.value = ''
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
  snapToggle.checked = store.snapEnabled
  snapSize.value = String(store.snapSize)

  refreshNodeOptions()
  refreshRelationOptions()
  refreshSelectedNodeForm()
  refreshLinkLists()
}

function refreshSelectedNodeForm() {
  const nodeIndex = store.selectedNode
  const linkIndex = store.selectedLink
  const hasNodeSelection = nodeIndex !== null

  nodeTitleInput.disabled = !hasNodeSelection
  nodeDescriptionInput.disabled = !hasNodeSelection
  targetNodeSelect.disabled = !hasNodeSelection
  relationTypeSelect.disabled = !hasNodeSelection
  newRelationInput.disabled = !hasNodeSelection
  addLinkButton.disabled = !hasNodeSelection

  if (linkIndex !== null) {
    const [from, rel, to] = store.links[linkIndex]
    selectionKindInput.value = 'connection'
    selectionRelationInput.value = store.getRelationLabel(rel)
    selectionConnectionInput.value = `${store.nodes[from][1]} -> ${store.nodes[to][1]}`
  } else if (hasNodeSelection) {
    selectionKindInput.value = 'node'
    selectionRelationInput.value = ''
    selectionConnectionInput.value = ''
  } else {
    selectionKindInput.value = ''
    selectionRelationInput.value = ''
    selectionConnectionInput.value = ''
  }

  if (!hasNodeSelection) {
    nodeIdInput.value = ''
    nodeTitleInput.value = ''
    nodeDescriptionInput.value = ''
    return
  }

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

function refreshLinkLists() {
  outgoingList.innerHTML = ''
  incomingList.innerHTML = ''

  const selected = store.selectedNode
  if (selected === null) {
    outgoingList.innerHTML = '<p class="empty-state">Select a node to inspect connections.</p>'
    incomingList.innerHTML = '<p class="empty-state">Select a node to inspect connections.</p>'
    return
  }

  renderLinkList(outgoingList, store.outgoing[selected] ?? [], 'outgoing')
  renderLinkList(incomingList, store.incoming[selected] ?? [], 'incoming')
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
    remove.textContent = 'Remove'
    remove.addEventListener('click', () => {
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
