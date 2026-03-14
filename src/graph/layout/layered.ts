import {
  buildIncoming,
  buildOutgoing,
  calculateNodeLevels,
  finalizeLayout,
  getConnectedComponents,
  packLocalLayouts,
} from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutInput, GraphLayoutNode, GraphLayoutResult } from './types'

function computeBarycenterOrder(
  layer: number[],
  relatedLayer: number[],
  neighbors: number[][],
  orders: Map<number, number>,
  nodeMap: Map<number, GraphLayoutNode>,
  incoming: number[][],
  outgoing: number[][],
) {
  const relatedSet = new Set(relatedLayer)

  return [...layer].sort((left, right) => {
    const leftNeighbors = neighbors[left].filter((nodeIndex) => relatedSet.has(nodeIndex))
    const rightNeighbors = neighbors[right].filter((nodeIndex) => relatedSet.has(nodeIndex))

    const leftScore = leftNeighbors.length
      ? leftNeighbors.reduce((sum, nodeIndex) => sum + (orders.get(nodeIndex) ?? 0), 0) / leftNeighbors.length
      : Number.POSITIVE_INFINITY
    const rightScore = rightNeighbors.length
      ? rightNeighbors.reduce((sum, nodeIndex) => sum + (orders.get(nodeIndex) ?? 0), 0) / rightNeighbors.length
      : Number.POSITIVE_INFINITY

    if (leftScore !== rightScore) {
      return leftScore - rightScore
    }

    const leftDegree = incoming[left].length + outgoing[left].length
    const rightDegree = incoming[right].length + outgoing[right].length
    if (leftDegree !== rightDegree) {
      return rightDegree - leftDegree
    }

    const leftNode = nodeMap.get(left)
    const rightNode = nodeMap.get(right)
    const leftX = leftNode?.x ?? 0
    const rightX = rightNode?.x ?? 0
    if (leftX !== rightX) {
      return leftX - rightX
    }

    const leftY = leftNode?.y ?? 0
    const rightY = rightNode?.y ?? 0
    if (leftY !== rightY) {
      return leftY - rightY
    }

    return left - right
  })
}

function layoutLayeredComponent(input: GraphLayoutInput, component: number[]) {
  const componentSet = new Set(component)
  const componentLinks = input.links.filter(({ from, to }) => componentSet.has(from) && componentSet.has(to))
  const levels = calculateNodeLevels(input.nodes.length, componentLinks)
  const outgoing = buildOutgoing(input.nodes.length, componentLinks)
  const incoming = buildIncoming(input.nodes.length, componentLinks)
  const nodeMap = new Map(input.nodes.map((node) => [node.index, node]))
  const layers = new Map<number, number[]>()

  for (const nodeIndex of component) {
    const level = levels[nodeIndex]
    const layer = layers.get(level) ?? []
    layer.push(nodeIndex)
    layers.set(level, layer)
  }

  for (const layer of layers.values()) {
    layer.sort((left, right) => {
      const leftDegree = incoming[left].length + outgoing[left].length
      const rightDegree = incoming[right].length + outgoing[right].length
      if (leftDegree !== rightDegree) {
        return rightDegree - leftDegree
      }

      const leftNode = nodeMap.get(left)
      const rightNode = nodeMap.get(right)
      const leftX = leftNode?.x ?? 0
      const rightX = rightNode?.x ?? 0
      if (leftX !== rightX) {
        return leftX - rightX
      }

      return left - right
    })
  }

  const levelKeys = [...layers.keys()].sort((left, right) => left - right)
  for (let pass = 0; pass < 6; pass += 1) {
    const orders = new Map<number, number>()
    for (const level of levelKeys) {
      for (const [order, nodeIndex] of (layers.get(level) ?? []).entries()) {
        orders.set(nodeIndex, order)
      }
    }

    for (let index = 1; index < levelKeys.length; index += 1) {
      const currentLevel = levelKeys[index]
      const previousLayer = layers.get(levelKeys[index - 1]) ?? []
      const currentLayer = layers.get(currentLevel) ?? []
      layers.set(
        currentLevel,
        computeBarycenterOrder(currentLayer, previousLayer, incoming, orders, nodeMap, incoming, outgoing),
      )
    }

    for (let index = levelKeys.length - 2; index >= 0; index -= 1) {
      const currentLevel = levelKeys[index]
      const nextLayer = layers.get(levelKeys[index + 1]) ?? []
      const currentLayer = layers.get(currentLevel) ?? []
      layers.set(
        currentLevel,
        computeBarycenterOrder(currentLayer, nextLayer, outgoing, orders, nodeMap, incoming, outgoing),
      )
    }
  }

  const result: GraphLayoutResult = new Map()
  let xCursor = 0

  for (const level of levelKeys) {
    const layer = layers.get(level) ?? []
    const layerWidth = Math.max(...layer.map((nodeIndex) => nodeMap.get(nodeIndex)?.width ?? 0), 0)
    let yCursor = 0

    for (const nodeIndex of layer) {
      const node = nodeMap.get(nodeIndex)
      if (!node) {
        continue
      }

      result.set(nodeIndex, [xCursor, yCursor])
      yCursor += node.height + input.gapY
    }

    xCursor += layerWidth + input.gapX
  }

  return result
}

export const layeredLayout: GraphLayoutAlgorithmDefinition = {
  id: 'layered',
  label: 'Layered',
  description: 'Places connected graph components into directional layers with structural ordering.',
  apply(input) {
    const components = getConnectedComponents(input.nodes.length, input.links)
      .sort((left, right) => right.length - left.length || left[0] - right[0])
    const locals = components.map((component) => layoutLayeredComponent(input, component))
    return finalizeLayout(input, packLocalLayouts(input, locals, input.clusterGapX, input.clusterGapY))
  },
}
