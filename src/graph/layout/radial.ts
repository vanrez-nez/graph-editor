import { buildIncoming, buildUndirectedAdjacency, finalizeLayout, getConnectedComponents, getNodeDegrees, packLocalLayouts, shortestPathDistances } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutInput, GraphLayoutResult } from './types'

function layoutComponentRadially(input: GraphLayoutInput, component: number[]) {
  const componentSet = new Set(component)
  const componentNodes = input.nodes.filter((node) => componentSet.has(node.index))
  const componentLinks = input.links.filter(({ from, to }) => componentSet.has(from) && componentSet.has(to))
  const adjacency = buildUndirectedAdjacency(input.nodes.length, componentLinks)
  const degrees = getNodeDegrees(input.nodes.length, componentLinks)
  const incoming = buildIncoming(input.nodes.length, componentLinks)
  const rootIndex = [...component]
    .sort((left, right) => {
      const rootBias = (incoming[left].length === 0 ? 1 : 0) - (incoming[right].length === 0 ? 1 : 0)
      if (rootBias !== 0) {
        return rootBias < 0 ? 1 : -1
      }
      const degreeDelta = degrees[right] - degrees[left]
      if (degreeDelta !== 0) {
        return degreeDelta
      }
      return left - right
    })[0]
  const distances = shortestPathDistances(rootIndex, adjacency)
  const levels = new Map<number, number[]>()
  const radiusStep = Math.max(
    Math.max(...componentNodes.map((node) => node.width), 0) + input.gapX,
    Math.max(...componentNodes.map((node) => node.height), 0) + input.gapY,
  )

  for (const nodeIndex of component) {
    const distance = Number.isFinite(distances[nodeIndex]) ? distances[nodeIndex] : component.length
    const ring = levels.get(distance) ?? []
    ring.push(nodeIndex)
    levels.set(distance, ring)
  }

  const positions: GraphLayoutResult = new Map([[rootIndex, [0, 0]]])
  const angles = new Map<number, number>([[rootIndex, -Math.PI / 2]])

  for (const distance of [...levels.keys()].sort((left, right) => left - right)) {
    if (distance === 0) {
      continue
    }

    const ring = levels.get(distance) ?? []
    const radius = distance * radiusStep
    const sorted = [...ring].sort((left, right) => {
      const leftNeighbors = [...adjacency[left]].filter((nodeIndex) => distances[nodeIndex] < distance)
      const rightNeighbors = [...adjacency[right]].filter((nodeIndex) => distances[nodeIndex] < distance)
      const leftAngle = leftNeighbors.length
        ? leftNeighbors.reduce((sum, nodeIndex) => sum + (angles.get(nodeIndex) ?? 0), 0) / leftNeighbors.length
        : 0
      const rightAngle = rightNeighbors.length
        ? rightNeighbors.reduce((sum, nodeIndex) => sum + (angles.get(nodeIndex) ?? 0), 0) / rightNeighbors.length
        : 0
      if (leftAngle !== rightAngle) {
        return leftAngle - rightAngle
      }
      return left - right
    })

    const step = (Math.PI * 2) / Math.max(sorted.length, 1)
    sorted.forEach((nodeIndex, order) => {
      const angle = -Math.PI / 2 + order * step
      const node = input.nodes[nodeIndex]
      positions.set(nodeIndex, [
        Math.cos(angle) * radius - node.width / 2,
        Math.sin(angle) * radius - node.height / 2,
      ])
      angles.set(nodeIndex, angle)
    })
  }

  return positions
}

export const radialLayout: GraphLayoutAlgorithmDefinition = {
  id: 'radial',
  label: 'Radial',
  description: 'Places graph neighborhoods in concentric rings around central nodes.',
  apply(input) {
    const components = getConnectedComponents(input.nodes.length, input.links)
    const locals = components.map((component) => layoutComponentRadially(input, component))
    return finalizeLayout(input, packLocalLayouts(input, locals, input.clusterGapX, input.clusterGapY))
  },
}
