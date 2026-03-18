import type { GraphLayoutInput, GraphLayoutLink, GraphLayoutNode, GraphLayoutResult } from './types'

const LAYOUT_NODE_SEPARATION_GAP = 32

export function buildOutgoing(nodeCount: number, links: GraphLayoutLink[]) {
  const outgoing = Array.from({ length: nodeCount }, () => [] as number[])

  for (const { from, to } of links) {
    outgoing[from]?.push(to)
  }

  return outgoing
}

export function buildIncoming(nodeCount: number, links: GraphLayoutLink[]) {
  const incoming = Array.from({ length: nodeCount }, () => [] as number[])

  for (const { from, to } of links) {
    incoming[to]?.push(from)
  }

  return incoming
}

export function buildUndirectedAdjacency(nodeCount: number, links: GraphLayoutLink[]) {
  const adjacency = Array.from({ length: nodeCount }, () => new Set<number>())

  for (const { from, to } of links) {
    adjacency[from]?.add(to)
    adjacency[to]?.add(from)
  }

  return adjacency
}

export function buildNodeMap(nodes: GraphLayoutNode[]) {
  return new Map(nodes.map((node) => [node.index, node]))
}

export function getNodeDegrees(nodeCount: number, links: GraphLayoutLink[]) {
  const degrees = Array.from({ length: nodeCount }, () => 0)

  for (const { from, to } of links) {
    degrees[from] += 1
    degrees[to] += 1
  }

  return degrees
}

export function sortNodeIndexesByDegree(input: GraphLayoutInput) {
  const degrees = getNodeDegrees(input.nodes.length, input.links)

  return input.nodes
    .map((node) => node.index)
    .sort((left, right) => {
      const degreeDelta = degrees[right] - degrees[left]
      if (degreeDelta !== 0) {
        return degreeDelta
      }

      const leftNode = input.nodes[left]
      const rightNode = input.nodes[right]
      const yDelta = leftNode.y - rightNode.y
      if (yDelta !== 0) {
        return yDelta
      }

      const xDelta = leftNode.x - rightNode.x
      if (xDelta !== 0) {
        return xDelta
      }

      return left - right
    })
}

export function calculateNodeLevels(nodeCount: number, links: GraphLayoutLink[]) {
  const incomingCount = Array.from({ length: nodeCount }, () => 0)
  const outgoing = buildOutgoing(nodeCount, links)

  for (const { to } of links) {
    incomingCount[to] += 1
  }

  const queue: number[] = []
  const levels = Array.from({ length: nodeCount }, () => 0)

  for (let index = 0; index < nodeCount; index += 1) {
    if (incomingCount[index] === 0) {
      queue.push(index)
    }
  }

  let cursor = 0
  while (cursor < queue.length) {
    const current = queue[cursor]
    cursor += 1

    for (const next of outgoing[current]) {
      levels[next] = Math.max(levels[next], levels[current] + 1)
      incomingCount[next] -= 1
      if (incomingCount[next] === 0) {
        queue.push(next)
      }
    }
  }

  let fallbackLevel = Math.max(0, ...levels)
  for (let index = 0; index < nodeCount; index += 1) {
    if (incomingCount[index] > 0 && levels[index] === 0) {
      fallbackLevel += 1
      levels[index] = fallbackLevel
    }
  }

  return levels
}

export function getConnectedComponents(nodeCount: number, links: GraphLayoutLink[]) {
  const adjacency = buildUndirectedAdjacency(nodeCount, links)
  const visited = Array.from({ length: nodeCount }, () => false)
  const components: number[][] = []

  for (let index = 0; index < nodeCount; index += 1) {
    if (visited[index]) {
      continue
    }

    const component: number[] = []
    const queue = [index]
    visited[index] = true

    let cursor = 0
    while (cursor < queue.length) {
      const current = queue[cursor]
      cursor += 1
      component.push(current)

      for (const next of adjacency[current]) {
        if (visited[next]) {
          continue
        }
        visited[next] = true
        queue.push(next)
      }
    }

    components.push(component)
  }

  return components
}

export function shortestPathDistances(
  startIndex: number,
  adjacency: Array<Set<number>>,
) {
  const distances = Array.from({ length: adjacency.length }, () => Number.POSITIVE_INFINITY)
  const queue = [startIndex]
  distances[startIndex] = 0

  let cursor = 0
  while (cursor < queue.length) {
    const current = queue[cursor]
    cursor += 1

    for (const next of adjacency[current]) {
      if (distances[next] !== Number.POSITIVE_INFINITY) {
        continue
      }
      distances[next] = distances[current] + 1
      queue.push(next)
    }
  }

  return distances
}

export function finalizeLayout(input: GraphLayoutInput, raw: GraphLayoutResult) {
  const positions = new Map<number, [number, number]>()
  for (const node of input.nodes) {
    positions.set(node.index, raw.get(node.index) ?? [node.x, node.y])
  }

  const currentBounds = getBounds(input.nodes, new Map(input.nodes.map((node) => [node.index, [node.x, node.y] as [number, number]])))
  const nextBounds = getBounds(input.nodes, positions)
  const deltaX = currentBounds.centerX - nextBounds.centerX
  const deltaY = currentBounds.centerY - nextBounds.centerY

  for (const [index, [x, y]] of positions) {
    positions.set(index, [Math.round(x + deltaX), Math.round(y + deltaY)])
  }

  return resolveLayoutOverlaps(input, positions)
}

export function getBounds(nodes: GraphLayoutNode[], positions: GraphLayoutResult) {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const node of nodes) {
    const position = positions.get(node.index)
    if (!position) {
      continue
    }

    const [x, y] = position
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + node.width)
    maxY = Math.max(maxY, y + node.height)
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      width: 0,
      height: 0,
      centerX: 0,
      centerY: 0,
    }
  }

  const width = maxX - minX
  const height = maxY - minY
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  }
}

export function packLocalLayouts(
  input: GraphLayoutInput,
  locals: Array<GraphLayoutResult>,
  gapX: number,
  gapY: number,
) {
  if (locals.length === 0) {
    return new Map<number, [number, number]>()
  }

  const blocks = locals.map((positions) => {
    const indexes = [...positions.keys()]
    const nodes = input.nodes.filter((node) => indexes.includes(node.index))
    return {
      positions,
      bounds: getBounds(nodes, positions),
    }
  })

  const targetColumns = Math.max(1, Math.ceil(Math.sqrt(blocks.length)))
  const packed = new Map<number, [number, number]>()
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  let column = 0

  for (const block of blocks) {
    if (column >= targetColumns) {
      cursorX = 0
      cursorY += rowHeight + gapY
      rowHeight = 0
      column = 0
    }

    for (const [index, [x, y]] of block.positions) {
      packed.set(index, [
        x - block.bounds.minX + cursorX,
        y - block.bounds.minY + cursorY,
      ])
    }

    cursorX += block.bounds.width + gapX
    rowHeight = Math.max(rowHeight, block.bounds.height)
    column += 1
  }

  return packed
}

export function createSeededRandom(seed: number) {
  let value = seed >>> 0

  return function nextRandom() {
    value += 0x6d2b79f5
    let result = Math.imul(value ^ (value >>> 15), value | 1)
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61)
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296
  }
}

export function average(values: number[]) {
  if (!values.length) {
    return 0
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function resolveLayoutOverlaps(input: GraphLayoutInput, positions: GraphLayoutResult) {
  const resolved = new Map<number, [number, number]>()
  const orderedNodes = [...input.nodes].sort((left, right) => {
    const leftPosition = positions.get(left.index) ?? [left.x, left.y]
    const rightPosition = positions.get(right.index) ?? [right.x, right.y]
    if (leftPosition[1] !== rightPosition[1]) {
      return leftPosition[1] - rightPosition[1]
    }
    if (leftPosition[0] !== rightPosition[0]) {
      return leftPosition[0] - rightPosition[0]
    }
    return left.index - right.index
  })

  for (const node of orderedNodes) {
    const basePosition = positions.get(node.index) ?? [node.x, node.y]
    const resolvedPosition = findNearestNonOverlappingLayoutPosition(node, basePosition, orderedNodes, resolved)
    resolved.set(node.index, resolvedPosition)
  }

  return resolved
}

function findNearestNonOverlappingLayoutPosition(
  node: GraphLayoutNode,
  basePosition: [number, number],
  allNodes: GraphLayoutNode[],
  resolved: Map<number, [number, number]>,
) {
  if (!doesLayoutPositionOverlap(node, basePosition, allNodes, resolved)) {
    return basePosition
  }

  const stepX = Math.max(node.width / 2, LAYOUT_NODE_SEPARATION_GAP * 2)
  const stepY = Math.max(node.height / 2, LAYOUT_NODE_SEPARATION_GAP * 2)

  for (let ring = 1; ring <= 24; ring += 1) {
    const candidates = buildLayoutRingCandidates(basePosition[0], basePosition[1], stepX, stepY, ring)
    for (const candidate of candidates) {
      if (!doesLayoutPositionOverlap(node, candidate, allNodes, resolved)) {
        return candidate
      }
    }
  }

  return basePosition
}

function doesLayoutPositionOverlap(
  node: GraphLayoutNode,
  position: [number, number],
  allNodes: GraphLayoutNode[],
  resolved: Map<number, [number, number]>,
) {
  const bounds = createExpandedLayoutBounds(position[0], position[1], node.width, node.height)

  for (const otherNode of allNodes) {
    if (otherNode.index === node.index) {
      continue
    }

    const otherPosition = resolved.get(otherNode.index)
    if (!otherPosition) {
      continue
    }

    if (rectsOverlap(bounds, createExpandedLayoutBounds(otherPosition[0], otherPosition[1], otherNode.width, otherNode.height))) {
      return true
    }
  }

  return false
}

function createExpandedLayoutBounds(x: number, y: number, width: number, height: number) {
  const inset = LAYOUT_NODE_SEPARATION_GAP / 2
  return {
    x: x - inset,
    y: y - inset,
    width: width + LAYOUT_NODE_SEPARATION_GAP,
    height: height + LAYOUT_NODE_SEPARATION_GAP,
  }
}

function rectsOverlap(
  left: { x: number, y: number, width: number, height: number },
  right: { x: number, y: number, width: number, height: number },
) {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  )
}

function buildLayoutRingCandidates(
  baseX: number,
  baseY: number,
  stepX: number,
  stepY: number,
  ring: number,
) {
  const candidates: Array<[number, number]> = []

  for (let dx = -ring; dx <= ring; dx += 1) {
    for (let dy = -ring; dy <= ring; dy += 1) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) {
        continue
      }

      candidates.push([
        Math.round(baseX + stepX * dx),
        Math.round(baseY + stepY * dy),
      ])
    }
  }

  candidates.sort((left, right) => {
    const leftDx = left[0] - baseX
    const leftDy = left[1] - baseY
    const rightDx = right[0] - baseX
    const rightDy = right[1] - baseY
    const leftDistance = leftDx * leftDx + leftDy * leftDy
    const rightDistance = rightDx * rightDx + rightDy * rightDy

    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance
    }
    if (left[1] !== right[1]) {
      return left[1] - right[1]
    }
    return left[0] - right[0]
  })

  return candidates
}
