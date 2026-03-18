import { defineStore } from 'pinia'
import { computed, ref, shallowRef, triggerRef } from 'vue'
import { GraphStore, NODE_HEIGHT, NODE_WIDTH, normalizeGraphData, type GraphData, type GraphNodeTuple, type GraphLinkTuple, type GraphRelationTuple, type NodePatch } from '../graph/model'
import { createEmptyGraph, createSampleGraph } from '../graph/sample'
import type { GraphEditor } from '../graph/editor'
import { runGraphLayoutAlgorithm, type GraphLayoutAlgorithmId } from '../graph/layout'
import { debounce } from '../utils'

const MAX_UNDO = 50
const STORAGE_KEY = 'idle-game:graph'
const PASTE_OFFSET = 40

interface ClipboardData {
  nodes: GraphNodeTuple[]
  links: GraphLinkTuple[]
  relationTypes: GraphRelationTuple[]
}

function loadFromStorage(): GraphData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return normalizeGraphData(JSON.parse(raw))
  } catch {
    return null
  }
}

function resolveNewNodeIdentity(store: GraphStore) {
  let ordinal = store.nodes.length + 1

  while (store.hasNodeId(`node_${ordinal}`)) {
    ordinal += 1
  }

  return {
    id: `node_${ordinal}`,
    title: `Node ${ordinal}`,
  }
}

function snapCoordinate(value: number, snapEnabled: boolean, snapSize: number) {
  if (!snapEnabled) {
    return Math.round(value)
  }

  return Math.round(value / snapSize) * snapSize
}

function isNodePositionOccupied(nodes: GraphNodeTuple[], x: number, y: number) {
  return nodes.some(([, , , [nodeX, nodeY]]) =>
    Math.abs(nodeX - x) < NODE_WIDTH * 0.75 &&
    Math.abs(nodeY - y) < NODE_HEIGHT * 0.75,
  )
}

function resolveNewNodePosition(store: GraphStore, x: number, y: number): [number, number] {
  const baseX = snapCoordinate(x, store.snapEnabled, store.snapSize)
  const baseY = snapCoordinate(y, store.snapEnabled, store.snapSize)

  if (!isNodePositionOccupied(store.nodes, baseX, baseY)) {
    return [baseX, baseY]
  }

  const stepX = Math.max(store.snapSize * 2, 96)
  const stepY = Math.max(store.snapSize * 2, 72)

  for (let ring = 1; ring <= 24; ring += 1) {
    const candidates: Array<[number, number]> = [
      [baseX + stepX * ring, baseY],
      [baseX + stepX * ring, baseY + stepY * ring],
      [baseX, baseY + stepY * ring],
      [baseX - stepX * ring, baseY + stepY * ring],
      [baseX - stepX * ring, baseY],
      [baseX - stepX * ring, baseY - stepY * ring],
      [baseX, baseY - stepY * ring],
      [baseX + stepX * ring, baseY - stepY * ring],
    ]

    for (const [candidateX, candidateY] of candidates) {
      if (!isNodePositionOccupied(store.nodes, candidateX, candidateY)) {
        return [candidateX, candidateY]
      }
    }
  }

  return [baseX + stepX, baseY + stepY]
}

export const useGraphStore = defineStore('graph', () => {
  const saved = loadFromStorage()
  const graphStoreInstance = shallowRef(new GraphStore(saved ?? createSampleGraph()))

  const dirty = ref(false)
  const selectedNodeIndex = ref<number | null>(graphStoreInstance.value.selectedNode)
  const selectedLinkIndex = ref<number | null>(graphStoreInstance.value.selectedLink)
  const selectedNodeCount = ref(graphStoreInstance.value.selectedNode === null ? 0 : 1)
  const activePanel = computed<'document' | 'composite' | 'node' | 'connection'>(() => {
    if (selectedLinkIndex.value !== null) return 'connection'
    if (selectedNodeCount.value > 1) return 'composite'
    if (selectedNodeIndex.value !== null) return 'node'
    return 'document'
  })

  const undoStack: GraphData[] = []
  const redoStack: GraphData[] = []
  let lastSnapshotField: string | null = null

  // Persistence
  const persist = debounce(() => {
    try {
      const data = graphStoreInstance.value.cloneData()
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch { /* storage full or unavailable */ }
  }, 500)

  function syncSelectionState() {
    selectedNodeIndex.value = graphStoreInstance.value.selectedNode
    selectedLinkIndex.value = graphStoreInstance.value.selectedLink
  }

  function setSelectedNodeCount(count: number) {
    selectedNodeCount.value = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
  }

  function notify() {
    syncSelectionState()
    triggerRef(graphStoreInstance)
    dirty.value = true
    persist()
  }

  function refresh() {
    syncSelectionState()
    triggerRef(graphStoreInstance)
  }

  // Getters (delegate to instance)
  function getStore() { return graphStoreInstance.value }

  // Undo / redo
  function snapshot() {
    undoStack.push(structuredClone(graphStoreInstance.value.data))
    if (undoStack.length > MAX_UNDO) undoStack.shift()
    redoStack.length = 0
  }

  function snapshotField(field: string) {
    if (lastSnapshotField !== field) {
      snapshot()
      lastSnapshotField = field
    }
  }

  function clearSnapshotField() {
    lastSnapshotField = null
  }

  function undo(editor: GraphEditor) {
    const previous = undoStack.pop()
    if (!previous) return
    redoStack.push(structuredClone(graphStoreInstance.value.data))
    graphStoreInstance.value.restoreData(previous)
    editor.rebuild()
    notify()
  }

  function redo(editor: GraphEditor) {
    const next = redoStack.pop()
    if (!next) return
    undoStack.push(structuredClone(graphStoreInstance.value.data))
    graphStoreInstance.value.restoreData(next)
    editor.rebuild()
    notify()
  }

  // Actions
  function updateNode(index: number, patch: NodePatch, editor?: GraphEditor) {
    graphStoreInstance.value.updateNode(index, patch)
    if (editor) editor.refreshNode(index)
    notify()
  }

  function removeNode(editor: GraphEditor) {
    const s = graphStoreInstance.value
    if (s.selectedNode === null) return
    snapshot()
    s.removeNode(s.selectedNode)
    s.clearSelection()
    editor.rebuild()
    notify()
  }

  function removeLink(editor: GraphEditor) {
    const s = graphStoreInstance.value
    if (s.selectedLink === null) return
    const sourceNode = s.links[s.selectedLink]?.[0] ?? null
    snapshot()
    s.removeLink(s.selectedLink)
    if (sourceNode !== null && s.nodes[sourceNode]) {
      s.setNodeSelection(sourceNode)
    }
    editor.rebuildEdges()
    editor.refreshHighlights()
    notify()
  }

  function removeLinkByIndex(linkIndex: number, editor: GraphEditor) {
    const s = graphStoreInstance.value
    const sourceNode = s.links[linkIndex]?.[0] ?? null
    snapshot()
    s.removeLink(linkIndex)
    if (sourceNode !== null && s.nodes[sourceNode]) {
      s.setNodeSelection(sourceNode)
    }
    editor.rebuildEdges()
    editor.refreshHighlights()
    notify()
  }

  function addLink(from: number, rel: number, to: number, editor: GraphEditor) {
    snapshot()
    graphStoreInstance.value.addLink(from, rel, to)
    editor.rebuildEdges()
    notify()
  }

  function createNode(editor: GraphEditor) {
    snapshot()
    clearSnapshotField()

    if (editor.sliceActive) {
      editor.closeSlice()
    }

    const store = graphStoreInstance.value
    const center = editor.getViewportCenter()
    const position = resolveNewNodePosition(
      store,
      center.x - NODE_WIDTH / 2,
      center.y - NODE_HEIGHT / 2,
    )
    const { id, title } = resolveNewNodeIdentity(store)
    const nodeIndex = store.nodes.push([id, title, '', position]) - 1

    selectedNodeCount.value = 1
    editor.rebuild()
    editor.setSingleNodeSelection(nodeIndex)
    notify()
  }

  function setNodeSelection(index: number | null) {
    graphStoreInstance.value.setNodeSelection(index!)
    refresh()
  }

  function setLinkSelection(index: number) {
    graphStoreInstance.value.setLinkSelection(index)
    refresh()
  }

  function clearSelection() {
    graphStoreInstance.value.clearSelection()
    refresh()
  }

  function setSnap(enabled: boolean, size: number) {
    graphStoreInstance.value.setSnap(enabled, size)
    notify()
  }

  function ensureRelationType(label: string) {
    return graphStoreInstance.value.ensureRelationType(label)
  }

  function renameRelationType(index: number, label: string, editor: GraphEditor) {
    snapshot()
    graphStoreInstance.value.renameRelationType(index, label)
    editor.rebuildEdges()
    notify()
  }

  function setRelationColor(index: number, color: string, editor: GraphEditor) {
    snapshot()
    graphStoreInstance.value.setRelationColor(index, color)
    editor.rebuildEdges()
    notify()
  }

  function removeRelationType(index: number, editor: GraphEditor) {
    snapshot()
    graphStoreInstance.value.removeRelationType(index)
    editor.rebuildEdges()
    notify()
  }

  function updateRelation(linkIndex: number, value: string, editor: GraphEditor) {
    snapshotField('relation')
    const relIndex = graphStoreInstance.value.ensureRelationType(value)
    graphStoreInstance.value.links[linkIndex][1] = relIndex
    editor.rebuildEdges()
    notify()
  }

  function setName(value: string) {
    snapshotField('doc-name')
    graphStoreInstance.value.name = value
    notify()
  }

  function setDescription(value: string) {
    snapshotField('doc-description')
    graphStoreInstance.value.description = value
    notify()
  }

  function applyLayout(
    algorithmId: GraphLayoutAlgorithmId,
    editor: GraphEditor,
    selectedNodeIndexes?: Iterable<number>,
  ) {
    const s = graphStoreInstance.value
    const targetNodeIndexes = Array.from(
      new Set(
        selectedNodeIndexes
          ? [...selectedNodeIndexes].filter((nodeIndex) => nodeIndex >= 0 && nodeIndex < s.nodes.length)
          : s.nodes.map((_, index) => index),
      ),
    ).sort((left, right) => left - right)

    if (targetNodeIndexes.length === 0) {
      return
    }

    snapshot()
    clearSnapshotField()

    const globalToLocal = new Map<number, number>()
    targetNodeIndexes.forEach((nodeIndex, localIndex) => {
      globalToLocal.set(nodeIndex, localIndex)
    })

    const positions = runGraphLayoutAlgorithm(algorithmId, {
      nodes: targetNodeIndexes.map((nodeIndex, localIndex) => {
        const [, , , [x, y]] = s.nodes[nodeIndex]
        const size = editor.getNodeLayoutSize(nodeIndex)
        return {
          index: localIndex,
          x,
          y,
          width: size.width,
          height: size.height,
        }
      }),
      links: s.links.flatMap(([from, , to]) => {
        const localFrom = globalToLocal.get(from)
        const localTo = globalToLocal.get(to)
        if (localFrom === undefined || localTo === undefined) {
          return []
        }

        return [{
          from: localFrom,
          to: localTo,
        }]
      }),
      gapX: 140,
      gapY: 80,
      clusterGapX: 240,
      clusterGapY: 200,
    })

    for (const [localIndex, [x, y]] of positions) {
      const nodeIndex = targetNodeIndexes[localIndex]
      if (nodeIndex === undefined) {
        continue
      }

      s.moveNode(nodeIndex, x, y)
    }

    editor.rebuild()
    editor.fitToNodes(targetNodeIndexes)
    notify()
  }

  function loadData(data: GraphData, editor: GraphEditor) {
    graphStoreInstance.value = new GraphStore(data)
    undoStack.length = 0
    redoStack.length = 0
    clearSnapshotField()
    selectedNodeCount.value = 0
    editor.setStore(graphStoreInstance.value)
    notify()
    dirty.value = false
  }

  function loadSample(editor: GraphEditor) {
    graphStoreInstance.value = new GraphStore(createSampleGraph())
    undoStack.length = 0
    redoStack.length = 0
    clearSnapshotField()
    selectedNodeCount.value = 0
    editor.setStore(graphStoreInstance.value)
    notify()
    dirty.value = false
  }

  function newDocument(editor: GraphEditor) {
    graphStoreInstance.value = new GraphStore(createEmptyGraph())
    undoStack.length = 0
    redoStack.length = 0
    clearSnapshotField()
    selectedNodeCount.value = 0
    editor.setStore(graphStoreInstance.value)
    notify()
    dirty.value = false
  }

  function markClean() {
    dirty.value = false
  }

  function saveToFile() {
    const s = graphStoreInstance.value
    const blob = new Blob([JSON.stringify(s.cloneData(), null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    const filename = s.name.trim()
    anchor.download = filename ? `${filename}.json` : 'graph.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function loadFromFile(file: File, editor: GraphEditor) {
    const text = await file.text()
    const data = normalizeGraphData(JSON.parse(text))
    loadData(data, editor)
  }

  let clipboard: ClipboardData | null = null

  function copySelection(selectedNodeIndexes: Set<number>) {
    if (selectedNodeIndexes.size === 0) return
    const s = graphStoreInstance.value
    const indexList = [...selectedNodeIndexes]
    const indexSet = new Set(indexList)

    const nodes: GraphNodeTuple[] = indexList.map(i => {
      const [id, title, desc, [x, y]] = s.nodes[i]
      return [id, title, desc, [x, y]]
    })

    // Collect relation types used by internal links
    const relIndexSet = new Set<number>()
    const links: GraphLinkTuple[] = []
    for (const [from, rel, to, endpoints] of s.links) {
      if (indexSet.has(from) && indexSet.has(to)) {
        relIndexSet.add(rel)
        links.push(
          endpoints
            ? [indexList.indexOf(from), rel, indexList.indexOf(to), structuredClone(endpoints)]
            : [indexList.indexOf(from), rel, indexList.indexOf(to)],
        )
      }
    }

    // Remap relation indexes to a compact array
    const relMap = new Map<number, number>()
    const relationTypes: GraphRelationTuple[] = []
    for (const ri of relIndexSet) {
      relMap.set(ri, relationTypes.length)
      relationTypes.push([...s.relationTypes[ri]] as GraphRelationTuple)
    }
    for (const link of links) {
      link[1] = relMap.get(link[1])!
    }

    clipboard = { nodes, links, relationTypes }
  }

  function pasteClipboard(editor: GraphEditor) {
    if (!clipboard) return
    snapshot()
    const s = graphStoreInstance.value
    const baseIndex = s.nodes.length

    // Map clipboard relation types to store relation types
    const relMap: number[] = clipboard.relationTypes.map(([label]) =>
      s.ensureRelationType(label),
    )

    // Add nodes with offset and unique ids
    for (const [id, title, desc, [x, y]] of clipboard.nodes) {
      let newId = id
      let suffix = 1
      while (s.hasNodeId(newId)) {
        newId = `${id}_${suffix++}`
      }
      s.nodes.push([newId, title, desc, [x + PASTE_OFFSET, y + PASTE_OFFSET]])
    }

    // Add links
    for (const [from, rel, to, endpoints] of clipboard.links) {
      s.addLink(
        baseIndex + from,
        relMap[rel],
        baseIndex + to,
        endpoints
          ? {
              source: endpoints[0] ? { side: endpoints[0][0], slot: endpoints[0][1] } : null,
              target: endpoints[1] ? { side: endpoints[1][0], slot: endpoints[1][1] } : null,
            }
          : undefined,
      )
    }

    editor.rebuild()
    notify()
  }

  function hasClipboard() {
    return clipboard !== null
  }

  function deleteSelection(editor: GraphEditor) {
    const s = graphStoreInstance.value
    if (s.selectedLink !== null) {
      removeLink(editor)
    } else if (s.selectedNode !== null) {
      removeNode(editor)
    }
  }

  return {
    graphStoreInstance,
    selectedNodeIndex,
    selectedLinkIndex,
    selectedNodeCount,
    activePanel,
    getStore,
    snapshot,
    snapshotField,
    clearSnapshotField,
    undo,
    redo,
    updateNode,
    removeNode,
    removeLink,
    removeLinkByIndex,
    addLink,
    createNode,
    setNodeSelection,
    setLinkSelection,
    setSelectedNodeCount,
    clearSelection,
    setSnap,
    ensureRelationType,
    renameRelationType,
    setRelationColor,
    removeRelationType,
    updateRelation,
    applyLayout,
    setName,
    setDescription,
    loadData,
    loadSample,
    newDocument,
    saveToFile,
    loadFromFile,
    copySelection,
    pasteClipboard,
    hasClipboard,
    dirty,
    markClean,
    deleteSelection,
    notify,
    refresh,
  }
})
