import { Rectangle } from 'pixi.js'
import type { GraphNodeTuple } from './model'

export const NODE_SEPARATION_GAP = 32
const AXIS_INTENT_SLOP = 24

export function intersectsRect(a: Rectangle, b: Rectangle) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

export function resolveNodeGroupMove(params: {
  nodeIndexes: number[]
  candidateNodeIndexes?: number[]
  originPositions: Map<number, [number, number]>
  deltaX: number
  deltaY: number
  nodes: GraphNodeTuple[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
}): [number, number] {
  const { deltaX, deltaY } = params
  if (!wouldOverlapNodeGroup({ ...params, deltaX, deltaY })) {
    return [deltaX, deltaY]
  }

  const horizontalFirst = resolveAxisConstrainedMove(params, ['x', 'y'], deltaX, deltaY)
  const verticalFirst = resolveAxisConstrainedMove(params, ['y', 'x'], deltaX, deltaY)
  const absoluteDeltaX = Math.abs(deltaX)
  const absoluteDeltaY = Math.abs(deltaY)

  if (absoluteDeltaX >= absoluteDeltaY + AXIS_INTENT_SLOP) {
    return horizontalFirst
  }

  if (absoluteDeltaY >= absoluteDeltaX + AXIS_INTENT_SLOP) {
    return verticalFirst
  }

  return scoreMove(horizontalFirst, deltaX, deltaY) >= scoreMove(verticalFirst, deltaX, deltaY)
    ? horizontalFirst
    : verticalFirst
}

export function wouldOverlapNodeGroup(params: {
  nodeIndexes: number[]
  candidateNodeIndexes?: number[]
  originPositions: Map<number, [number, number]>
  deltaX: number
  deltaY: number
  nodes: GraphNodeTuple[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
}) {
  const { nodeIndexes, candidateNodeIndexes, originPositions, deltaX, deltaY, nodes, getNodeWidth, getNodeHeight } = params
  const movingSet = new Set(nodeIndexes)
  const indexes = candidateNodeIndexes ?? nodes.map((_, index) => index)
  const movingBounds = nodeIndexes.map((nodeIndex) => {
    const [originX, originY] = originPositions.get(nodeIndex) ?? nodes[nodeIndex][3]
    return createExpandedNodeBounds(
      originX + deltaX,
      originY + deltaY,
      getNodeWidth(nodeIndex),
      getNodeHeight(nodeIndex),
    )
  })

  for (const movingRect of movingBounds) {
    for (const index of indexes) {
      if (movingSet.has(index)) {
        continue
      }

      const [, , , [otherX, otherY]] = nodes[index]
      const otherBounds = createExpandedNodeBounds(
        otherX,
        otherY,
        getNodeWidth(index),
        getNodeHeight(index),
      )
      if (intersectsRect(movingRect, otherBounds)) {
        return true
      }
    }
  }

  return false
}

export function findNearestFreeNodePosition(params: {
  x: number
  y: number
  width: number
  height: number
  nodes: GraphNodeTuple[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
  snap: (value: number) => number
  maxRing?: number
}): [number, number] {
  const { x, y, width, height, nodes, getNodeWidth, getNodeHeight, snap, maxRing = 24 } = params
  const baseX = snap(x)
  const baseY = snap(y)

  if (!wouldNodeOverlapAtPosition({
    x: baseX,
    y: baseY,
    width,
    height,
    nodes,
    getNodeWidth,
    getNodeHeight,
  })) {
    return [baseX, baseY] as [number, number]
  }

  const stepX = Math.max(width / 2, NODE_SEPARATION_GAP * 2)
  const stepY = Math.max(height / 2, NODE_SEPARATION_GAP * 2)

  for (let ring = 1; ring <= maxRing; ring += 1) {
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
      const snappedX = snap(candidateX)
      const snappedY = snap(candidateY)
      if (!wouldNodeOverlapAtPosition({
        x: snappedX,
        y: snappedY,
        width,
        height,
        nodes,
        getNodeWidth,
        getNodeHeight,
      })) {
        return [snappedX, snappedY]
      }
    }
  }

  return [snap(baseX + stepX), snap(baseY + stepY)] as [number, number]
}

export function wouldNodeOverlapAtPosition(params: {
  x: number
  y: number
  width: number
  height: number
  nodes: GraphNodeTuple[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
  excludeNodeIndexes?: Iterable<number>
}) {
  const { x, y, width, height, nodes, getNodeWidth, getNodeHeight, excludeNodeIndexes } = params
  const excluded = new Set(excludeNodeIndexes ?? [])
  const candidateBounds = createExpandedNodeBounds(x, y, width, height)

  for (let index = 0; index < nodes.length; index += 1) {
    if (excluded.has(index)) {
      continue
    }

    const [, , , [nodeX, nodeY]] = nodes[index]
    const otherBounds = createExpandedNodeBounds(nodeX, nodeY, getNodeWidth(index), getNodeHeight(index))
    if (intersectsRect(candidateBounds, otherBounds)) {
      return true
    }
  }

  return false
}

function resolveAxisConstrainedMove(
  params: Parameters<typeof wouldOverlapNodeGroup>[0],
  order: Array<'x' | 'y'>,
  deltaX: number,
  deltaY: number,
) {
  let resolvedX = 0
  let resolvedY = 0

  for (const axis of order) {
    if (axis === 'x') {
      resolvedX = resolveAxisDelta(params, deltaX, resolvedX, resolvedY, 'x')
      continue
    }

    resolvedY = resolveAxisDelta(params, deltaY, resolvedX, resolvedY, 'y')
  }

  return [resolvedX, resolvedY] as [number, number]
}

function resolveAxisDelta(
  params: Parameters<typeof wouldOverlapNodeGroup>[0],
  targetDelta: number,
  fixedX: number,
  fixedY: number,
  axis: 'x' | 'y',
) {
  if (targetDelta === 0) {
    return 0
  }

  const testMove = (nextDelta: number) => wouldOverlapNodeGroup({
    ...params,
    deltaX: axis === 'x' ? nextDelta : fixedX,
    deltaY: axis === 'y' ? nextDelta : fixedY,
  })

  if (!testMove(targetDelta)) {
    return targetDelta
  }

  let low = 0
  let high = 1
  let best = 0

  for (let iteration = 0; iteration < 12; iteration += 1) {
    const mid = (low + high) / 2
    const testDelta = targetDelta * mid
    if (testMove(testDelta)) {
      high = mid
      continue
    }

    low = mid
    best = testDelta
  }

  return best
}

function scoreMove(
  resolved: [number, number],
  targetX: number,
  targetY: number,
) {
  const [resolvedX, resolvedY] = resolved
  const distanceScore = Math.abs(resolvedX) + Math.abs(resolvedY)
  const fidelityScore = (Math.abs(targetX - resolvedX) + Math.abs(targetY - resolvedY)) * -0.001
  return distanceScore + fidelityScore
}

function createExpandedNodeBounds(x: number, y: number, width: number, height: number) {
  return expandRect(new Rectangle(x, y, width, height), NODE_SEPARATION_GAP)
}

function expandRect(rect: Rectangle, padding: number) {
  const inset = padding / 2
  return new Rectangle(
    rect.x - inset,
    rect.y - inset,
    rect.width + padding,
    rect.height + padding,
  )
}
