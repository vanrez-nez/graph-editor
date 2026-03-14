import { buildIncoming, buildOutgoing, buildUndirectedAdjacency, finalizeLayout } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutResult } from './types'

export const treeLayout: GraphLayoutAlgorithmDefinition = {
  id: 'tree',
  label: 'Tree',
  description: 'Builds a top-down forest with centered children and balanced branches.',
  apply(input) {
    const outgoing = buildOutgoing(input.nodes.length, input.links)
    const incoming = buildIncoming(input.nodes.length, input.links)
    const adjacency = buildUndirectedAdjacency(input.nodes.length, input.links)
    const visited = Array.from({ length: input.nodes.length }, () => false)
    const children = new Map<number, number[]>()
    const roots: number[] = []
    const maxNodeHeight = Math.max(...input.nodes.map((node) => node.height), 0)

    const prioritizedRoots = input.nodes
      .map((node) => node.index)
      .sort((left, right) => {
        const leftIncoming = incoming[left].length
        const rightIncoming = incoming[right].length
        if (leftIncoming === 0 && rightIncoming !== 0) return -1
        if (rightIncoming === 0 && leftIncoming !== 0) return 1

        const outgoingDelta = outgoing[right].length - outgoing[left].length
        if (outgoingDelta !== 0) {
          return outgoingDelta
        }

        return left - right
      })

    function assignRoot(rootIndex: number) {
      if (visited[rootIndex]) {
        return
      }

      roots.push(rootIndex)
      const queue = [rootIndex]
      visited[rootIndex] = true

      let cursor = 0
      while (cursor < queue.length) {
        const current = queue[cursor]
        cursor += 1

        const orderedNeighbors = [
          ...outgoing[current],
          ...[...adjacency[current]].filter((nodeIndex) => !outgoing[current].includes(nodeIndex)),
        ]

        for (const next of orderedNeighbors) {
          if (visited[next]) {
            continue
          }

          visited[next] = true
          queue.push(next)
          const list = children.get(current) ?? []
          list.push(next)
          children.set(current, list)
        }
      }
    }

    for (const nodeIndex of prioritizedRoots) {
      assignRoot(nodeIndex)
    }

    const subtreeWidths = new Map<number, number>()
    const nodeMap = new Map(input.nodes.map((node) => [node.index, node]))

    function measure(nodeIndex: number): number {
      const node = nodeMap.get(nodeIndex)
      if (!node) {
        return 0
      }

      const childIndexes = children.get(nodeIndex) ?? []
      if (!childIndexes.length) {
        subtreeWidths.set(nodeIndex, node.width)
        return node.width
      }

      const totalChildrenWidth = childIndexes.reduce((sum, childIndex) => sum + measure(childIndex), 0)
      const totalGap = input.gapX * Math.max(0, childIndexes.length - 1)
      const width = Math.max(node.width, totalChildrenWidth + totalGap)
      subtreeWidths.set(nodeIndex, width)
      return width
    }

    roots.forEach((rootIndex) => {
      measure(rootIndex)
    })

    const result: GraphLayoutResult = new Map()

    function place(nodeIndex: number, left: number, depth: number) {
      const node = nodeMap.get(nodeIndex)
      const subtreeWidth = subtreeWidths.get(nodeIndex) ?? node?.width ?? 0
      if (!node) {
        return
      }

      result.set(nodeIndex, [
        left + (subtreeWidth - node.width) / 2,
        depth * (maxNodeHeight + input.gapY),
      ])

      const childIndexes = children.get(nodeIndex) ?? []
      let cursor = left
      for (const childIndex of childIndexes) {
        const childWidth = subtreeWidths.get(childIndex) ?? 0
        place(childIndex, cursor, depth + 1)
        cursor += childWidth + input.gapX
      }
    }

    let rootLeft = 0
    for (const rootIndex of roots) {
      const rootWidth = subtreeWidths.get(rootIndex) ?? 0
      place(rootIndex, rootLeft, 0)
      rootLeft += rootWidth + input.clusterGapX
    }

    return finalizeLayout(input, result)
  },
}
