import { finalizeLayout, sortNodeIndexesByDegree } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutResult } from './types'

export const gridLayout: GraphLayoutAlgorithmDefinition = {
  id: 'grid',
  label: 'Grid',
  description: 'Deterministic row and column packing without considering link direction.',
  apply(input) {
    const order = sortNodeIndexesByDegree(input)
    const result: GraphLayoutResult = new Map()
    const maxWidth = Math.max(...input.nodes.map((node) => node.width), 0)
    const maxHeight = Math.max(...input.nodes.map((node) => node.height), 0)
    const columns = Math.max(1, Math.ceil(Math.sqrt(order.length)))

    order.forEach((nodeIndex, orderIndex) => {
      const row = Math.floor(orderIndex / columns)
      const column = orderIndex % columns
      result.set(nodeIndex, [
        column * (maxWidth + input.gapX),
        row * (maxHeight + input.gapY),
      ])
    })

    return finalizeLayout(input, result)
  },
}
