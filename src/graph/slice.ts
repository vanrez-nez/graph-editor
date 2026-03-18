import { GraphStore, type GraphData, type GraphLinkTuple, type GraphNodeTuple, type GraphRelationTuple } from './model'
import { runGraphLayoutAlgorithm } from './layout'
import type { GraphLayoutInput } from './layout/types'
import type { LinkEndpointTuple } from './linkSlots'

export interface SliceGraphData {
  rootNodeIndexes: number[]
  visibleNodeIndexes: number[]
  visibleNodeSet: Set<number>
  visibleLinkIndexes: number[]
  visibleLinkSet: Set<number>
  outgoing: number[][]
  incoming: number[][]
}

export interface SliceDocumentData {
  data: GraphData
  rootLocalNodeIndexes: number[]
  localToGlobalNodeIndexes: number[]
  originalVisibleGlobalNodeIndexes: number[]
  originalVisibleGlobalLinkIndexes: number[]
}

export function buildSliceGraph(params: {
  rootNodeIndexes: number[]
  nodes: GraphNodeTuple[]
  links: GraphLinkTuple[]
  outgoing: number[][]
  incoming: number[][]
}) {
  const { rootNodeIndexes, nodes, links, outgoing, incoming } = params
  const normalizedRoots = rootNodeIndexes.filter((nodeIndex, index) =>
    nodeIndex >= 0 &&
    nodeIndex < nodes.length &&
    rootNodeIndexes.indexOf(nodeIndex) === index,
  )

  const visibleNodeSet = new Set<number>(normalizedRoots)
  const visibleLinkSet = new Set<number>()

  for (const nodeIndex of normalizedRoots) {
    for (const linkIndex of outgoing[nodeIndex] ?? []) {
      const link = links[linkIndex]
      if (!link) {
        continue
      }
      visibleLinkSet.add(linkIndex)
      visibleNodeSet.add(link[0])
      visibleNodeSet.add(link[2])
    }
    for (const linkIndex of incoming[nodeIndex] ?? []) {
      const link = links[linkIndex]
      if (!link) {
        continue
      }
      visibleLinkSet.add(linkIndex)
      visibleNodeSet.add(link[0])
      visibleNodeSet.add(link[2])
    }
  }

  const visibleNodeIndexes = [...visibleNodeSet].sort((left, right) => left - right)
  const visibleLinkIndexes = [...visibleLinkSet].sort((left, right) => left - right)
  const filteredOutgoing = Array.from({ length: nodes.length }, () => [] as number[])
  const filteredIncoming = Array.from({ length: nodes.length }, () => [] as number[])

  for (const linkIndex of visibleLinkIndexes) {
    const link = links[linkIndex]
    if (!link) {
      continue
    }
    filteredOutgoing[link[0]]?.push(linkIndex)
    filteredIncoming[link[2]]?.push(linkIndex)
  }

  return {
    rootNodeIndexes: normalizedRoots,
    visibleNodeIndexes,
    visibleNodeSet,
    visibleLinkIndexes,
    visibleLinkSet,
    outgoing: filteredOutgoing,
    incoming: filteredIncoming,
  } satisfies SliceGraphData
}

export function buildSliceDocument(params: {
  rootNodeIndexes: number[]
  store: GraphStore
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
}) {
  const { rootNodeIndexes, store, getNodeWidth, getNodeHeight } = params
  const sliceGraph = buildSliceGraph({
    rootNodeIndexes,
    nodes: store.nodes,
    links: store.links,
    outgoing: store.outgoing,
    incoming: store.incoming,
  })
  const globalToLocalNodeIndex = new Map<number, number>()
  sliceGraph.visibleNodeIndexes.forEach((nodeIndex, localIndex) => {
    globalToLocalNodeIndex.set(nodeIndex, localIndex)
  })

  const positions = buildSlicePositions({
    nodeIndexes: sliceGraph.visibleNodeIndexes,
    linkIndexes: sliceGraph.visibleLinkIndexes,
    nodes: store.nodes,
    links: store.links,
    getNodeWidth,
    getNodeHeight,
  })

  const data: GraphData = {
    v: store.data.v,
    rt: store.relationTypes.map(([label, color]) => [label, color] as GraphRelationTuple),
    nd: sliceGraph.visibleNodeIndexes.map((nodeIndex) => {
      const [id, title, description, [x, y]] = store.nodes[nodeIndex]
      const position = positions.get(nodeIndex) ?? [x, y]
      return [id, title, description, [...position]] as GraphNodeTuple
    }),
    ln: sliceGraph.visibleLinkIndexes.flatMap((linkIndex) => {
      const link = store.links[linkIndex]
      if (!link) {
        return []
      }

      const localFrom = globalToLocalNodeIndex.get(link[0])
      const localTo = globalToLocalNodeIndex.get(link[2])
      if (localFrom === undefined || localTo === undefined) {
        return []
      }

      return [link[3]
        ? [localFrom, link[1], localTo, cloneLinkEndpoints(link[3])]
        : [localFrom, link[1], localTo]] as GraphLinkTuple[]
    }),
    cfg: cloneGraphConfig(store.data.cfg),
  }

  return {
    data,
    rootLocalNodeIndexes: sliceGraph.rootNodeIndexes
      .map((nodeIndex) => globalToLocalNodeIndex.get(nodeIndex))
      .filter((nodeIndex): nodeIndex is number => nodeIndex !== undefined),
    localToGlobalNodeIndexes: [...sliceGraph.visibleNodeIndexes],
    originalVisibleGlobalNodeIndexes: [...sliceGraph.visibleNodeIndexes],
    originalVisibleGlobalLinkIndexes: [...sliceGraph.visibleLinkIndexes],
  } satisfies SliceDocumentData
}

export function mergeSliceDocumentIntoStore(params: {
  parentStore: GraphStore
  sliceStore: GraphStore
  localToGlobalNodeIndexes: number[]
  originalVisibleGlobalNodeIndexes: number[]
  originalVisibleGlobalLinkIndexes: number[]
}) {
  const {
    parentStore,
    sliceStore,
    localToGlobalNodeIndexes,
    originalVisibleGlobalNodeIndexes,
    originalVisibleGlobalLinkIndexes,
  } = params

  const deletedGlobalNodeIndexes = originalVisibleGlobalNodeIndexes
    .filter((nodeIndex) => !localToGlobalNodeIndexes.includes(nodeIndex))
    .sort((left, right) => left - right)
  const deletedGlobalNodeSet = new Set<number>(deletedGlobalNodeIndexes)
  const originalVisibleGlobalLinkSet = new Set<number>(originalVisibleGlobalLinkIndexes)
  const keptNodeIndexes = parentStore.nodes
    .map((_, index) => index)
    .filter((index) => !deletedGlobalNodeSet.has(index))
  const globalToMergedNodeIndex = new Map<number, number>()
  keptNodeIndexes.forEach((globalIndex, mergedIndex) => {
    globalToMergedNodeIndex.set(globalIndex, mergedIndex)
  })

  const mergedRelations = parentStore.relationTypes.map(([label, color]) => [label, color] as GraphRelationTuple)
  const relationLabelToIndex = new Map<string, number>()
  mergedRelations.forEach(([label], index) => {
    relationLabelToIndex.set(label, index)
  })
  const sliceRelationIndexMap = sliceStore.relationTypes.map(([label, color]) => {
    const existing = relationLabelToIndex.get(label)
    if (existing !== undefined) {
      return existing
    }

    const nextIndex = mergedRelations.length
    mergedRelations.push([label, color])
    relationLabelToIndex.set(label, nextIndex)
    return nextIndex
  })

  const nextNodes = keptNodeIndexes.map((globalIndex) => {
    const localIndex = localToGlobalNodeIndexes.indexOf(globalIndex)
    if (localIndex >= 0) {
      const sliceNode = sliceStore.nodes[localIndex]
      const [, , , position] = parentStore.nodes[globalIndex]
      return [sliceNode[0], sliceNode[1], sliceNode[2], [...position]]
    }

    return cloneNodeTuple(parentStore.nodes[globalIndex])
  })

  const nextLinks: GraphLinkTuple[] = parentStore.links.flatMap((link, linkIndex) => {
    if (originalVisibleGlobalLinkSet.has(linkIndex)) {
      return []
    }
    if (deletedGlobalNodeSet.has(link[0]) || deletedGlobalNodeSet.has(link[2])) {
      return []
    }

    const from = globalToMergedNodeIndex.get(link[0])
    const to = globalToMergedNodeIndex.get(link[2])
    if (from === undefined || to === undefined) {
      return []
    }

    return [link[3]
      ? [from, link[1], to, cloneLinkEndpoints(link[3])]
      : [from, link[1], to]] as GraphLinkTuple[]
  })

  for (const link of sliceStore.links) {
    const globalFrom = localToGlobalNodeIndexes[link[0]]
    const globalTo = localToGlobalNodeIndexes[link[2]]
    const from = globalToMergedNodeIndex.get(globalFrom)
    const to = globalToMergedNodeIndex.get(globalTo)
    if (from === undefined || to === undefined) {
      continue
    }

    const rel = sliceRelationIndexMap[link[1]] ?? link[1]
    nextLinks.push(link[3]
      ? [from, rel, to, cloneLinkEndpoints(link[3])]
      : [from, rel, to])
  }

  const nextData: GraphData = {
    v: parentStore.data.v,
    rt: mergedRelations,
    nd: nextNodes,
    ln: nextLinks,
    cfg: cloneGraphConfig(parentStore.data.cfg),
  }

  const changed = JSON.stringify(nextData) !== JSON.stringify(parentStore.data)
  if (changed) {
    parentStore.restoreData(nextData)
  }

  return changed
}

export function buildSlicePositions(params: {
  nodeIndexes: number[]
  linkIndexes: number[]
  nodes: GraphNodeTuple[]
  links: GraphLinkTuple[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
}) {
  const { nodeIndexes, linkIndexes, nodes, links, getNodeWidth, getNodeHeight } = params
  const localIndexByGlobal = new Map<number, number>()

  nodeIndexes.forEach((nodeIndex, localIndex) => {
    localIndexByGlobal.set(nodeIndex, localIndex)
  })

  const localNodes = nodeIndexes.map((nodeIndex, localIndex) => {
    return {
      index: localIndex,
      x: 0,
      y: 0,
      width: getNodeWidth(nodeIndex),
      height: getNodeHeight(nodeIndex),
    }
  })

  const localLinks = linkIndexes.flatMap((linkIndex) => {
    const link = links[linkIndex]
    if (!link) {
      return []
    }

    const from = localIndexByGlobal.get(link[0])
    const to = localIndexByGlobal.get(link[2])
    if (from === undefined || to === undefined) {
      return []
    }

    return [{ from, to }]
  })

  const input: GraphLayoutInput = {
    nodes: localNodes,
    links: localLinks,
    gapX: 110,
    gapY: 60,
    clusterGapX: 180,
    clusterGapY: 140,
  }
  const localPositions = runGraphLayoutAlgorithm('clustered', input)

  const positions = new Map<number, [number, number]>()
  nodeIndexes.forEach((nodeIndex, localIndex) => {
    const position = localPositions.get(localIndex)
    if (position) {
      positions.set(nodeIndex, position)
      return
    }

    positions.set(nodeIndex, [...nodes[nodeIndex][3]])
  })

  return positions
}

function cloneGraphConfig(config: GraphData['cfg']) {
  if (!config) {
    return undefined
  }

  return {
    ...config,
    io: config.io ? [...config.io] as [string, string] : undefined,
    sl: config.sl ? [...config.sl] as [number, number, number, number] : undefined,
  }
}

function cloneNodeTuple(node: GraphNodeTuple): GraphNodeTuple {
  return [node[0], node[1], node[2], [...node[3]]]
}

function cloneLinkEndpoints(endpoints: LinkEndpointTuple): LinkEndpointTuple {
  return [
    endpoints[0] ? [endpoints[0][0], endpoints[0][1]] : null,
    endpoints[1] ? [endpoints[1][0], endpoints[1][1]] : null,
  ]
}
