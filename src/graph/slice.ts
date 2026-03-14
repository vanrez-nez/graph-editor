import type { GraphLinkTuple, GraphNodeTuple } from './model'
import { calculateNodeLevels, finalizeLayout, getConnectedComponents, getNodeDegrees, packLocalLayouts } from './layout/shared'
import type { GraphLayoutInput, GraphLayoutResult } from './layout/types'

export interface SliceGraphData {
  rootNodeIndexes: number[]
  visibleNodeIndexes: number[]
  visibleNodeSet: Set<number>
  visibleLinkIndexes: number[]
  visibleLinkSet: Set<number>
  outgoing: number[][]
  incoming: number[][]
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
  const localPositions = buildSliceClusteredLayout(input)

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

function buildSliceClusteredLayout(input: GraphLayoutInput) {
  const components = getConnectedComponents(input.nodes.length, input.links)
  const locals = components.map((component) => buildComponentLayout(input, component))
  return finalizeLayout(input, packLocalLayouts(input, locals, input.clusterGapX, input.clusterGapY))
}

function buildComponentLayout(input: GraphLayoutInput, component: number[]) {
  const componentSet = new Set(component)
  const componentLinks = input.links.filter(({ from, to }) => componentSet.has(from) && componentSet.has(to))
  const levels = calculateNodeLevels(input.nodes.length, componentLinks)
  const degrees = getNodeDegrees(input.nodes.length, componentLinks)
  const layers = new Map<number, number[]>()

  for (const nodeIndex of component) {
    const level = levels[nodeIndex]
    const list = layers.get(level) ?? []
    list.push(nodeIndex)
    layers.set(level, list)
  }

  for (const list of layers.values()) {
    list.sort((left, right) => {
      const degreeDelta = degrees[right] - degrees[left]
      if (degreeDelta !== 0) {
        return degreeDelta
      }
      return left - right
    })
  }

  const result: GraphLayoutResult = new Map()
  const maxWidth = Math.max(...component.map((nodeIndex) => input.nodes[nodeIndex].width), 0)
  const maxHeight = Math.max(...component.map((nodeIndex) => input.nodes[nodeIndex].height), 0)

  for (const [level, layer] of [...layers.entries()].sort((left, right) => left[0] - right[0])) {
    layer.forEach((nodeIndex, row) => {
      result.set(nodeIndex, [
        level * (maxWidth + input.gapX),
        row * (maxHeight + input.gapY),
      ])
    })
  }

  return result
}
