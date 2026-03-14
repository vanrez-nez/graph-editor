import { buildIncoming, buildOutgoing, calculateNodeLevels, finalizeLayout } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutResult } from './types'

function computeBarycenterOrder(
  layer: number[],
  relatedLayers: number[],
  neighbors: number[][],
  orders: Map<number, number>,
) {
  return [...layer].sort((left, right) => {
    const leftNeighbors = neighbors[left].filter((nodeIndex) => relatedLayers.includes(nodeIndex))
    const rightNeighbors = neighbors[right].filter((nodeIndex) => relatedLayers.includes(nodeIndex))

    const leftScore = leftNeighbors.length
      ? leftNeighbors.reduce((sum, nodeIndex) => sum + (orders.get(nodeIndex) ?? 0), 0) / leftNeighbors.length
      : Number.POSITIVE_INFINITY
    const rightScore = rightNeighbors.length
      ? rightNeighbors.reduce((sum, nodeIndex) => sum + (orders.get(nodeIndex) ?? 0), 0) / rightNeighbors.length
      : Number.POSITIVE_INFINITY

    if (leftScore !== rightScore) {
      return leftScore - rightScore
    }

    return left - right
  })
}

export const layeredLayout: GraphLayoutAlgorithmDefinition = {
  id: 'layered',
  label: 'Layered',
  description: 'Places nodes in directional layers so links flow across the graph.',
  apply(input) {
    const levels = calculateNodeLevels(input.nodes.length, input.links)
    const outgoing = buildOutgoing(input.nodes.length, input.links)
    const incoming = buildIncoming(input.nodes.length, input.links)
    const layers = new Map<number, number[]>()

    input.nodes.forEach((node) => {
      const level = levels[node.index]
      const list = layers.get(level) ?? []
      list.push(node.index)
      layers.set(level, list)
    })

    for (const list of layers.values()) {
      list.sort((left, right) => {
        const leftNode = input.nodes[left]
        const rightNode = input.nodes[right]
        const yDelta = leftNode.y - rightNode.y
        if (yDelta !== 0) {
          return yDelta
        }
        return left - right
      })
    }

    for (let pass = 0; pass < 4; pass += 1) {
      const levelKeys = [...layers.keys()].sort((left, right) => left - right)
      const orders = new Map<number, number>()
      for (const level of levelKeys) {
        for (const [order, nodeIndex] of (layers.get(level) ?? []).entries()) {
          orders.set(nodeIndex, order)
        }
      }

      for (let index = 1; index < levelKeys.length; index += 1) {
        const level = levelKeys[index]
        const previous = layers.get(levelKeys[index - 1]) ?? []
        const current = layers.get(level) ?? []
        layers.set(level, computeBarycenterOrder(current, previous, incoming, orders))
      }

      for (let index = levelKeys.length - 2; index >= 0; index -= 1) {
        const level = levelKeys[index]
        const next = layers.get(levelKeys[index + 1]) ?? []
        const current = layers.get(level) ?? []
        layers.set(level, computeBarycenterOrder(current, next, outgoing, orders))
      }
    }

    const result: GraphLayoutResult = new Map()
    const maxWidth = Math.max(...input.nodes.map((node) => node.width), 0)
    const maxHeight = Math.max(...input.nodes.map((node) => node.height), 0)

    for (const [level, layer] of [...layers.entries()].sort((left, right) => left[0] - right[0])) {
      layer.forEach((nodeIndex, row) => {
        result.set(nodeIndex, [
          level * (maxWidth + input.gapX),
          row * (maxHeight + input.gapY),
        ])
      })
    }

    return finalizeLayout(input, result)
  },
}
