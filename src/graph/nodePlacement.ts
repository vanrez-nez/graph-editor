import { Rectangle } from 'pixi.js'
import type { GraphNodeTuple } from './model'

export const NODE_SEPARATION_GAP = 32
const SNAP_COLLISION_MAGNET_THRESHOLD = 128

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

  const nearestCandidate = findNearestAxisAdjustedMove(
    params,
    deltaX,
    deltaY,
    SNAP_COLLISION_MAGNET_THRESHOLD,
  )
  if (nearestCandidate) {
    return nearestCandidate
  }

  return findNearestAxisAdjustedMove(params, deltaX, deltaY, Number.POSITIVE_INFINITY)
    ?? [0, 0]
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
    const candidates = buildRingCandidates(baseX, baseY, stepX, stepY, ring)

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

  return [baseX, baseY] as [number, number]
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

function findNearestAxisAdjustedMove(
  params: Parameters<typeof wouldOverlapNodeGroup>[0],
  targetDeltaX: number,
  targetDeltaY: number,
  maxJump: number,
) {
  const movingSet = new Set(params.nodeIndexes)
  const staticIndexes = params.candidateNodeIndexes ?? params.nodes.map((_, index) => index)
  const candidateMoves = new Map<string, [number, number]>()

  for (const nodeIndex of params.nodeIndexes) {
    const [originX, originY] = params.originPositions.get(nodeIndex) ?? params.nodes[nodeIndex][3]
    const movingWidth = params.getNodeWidth(nodeIndex)
    const movingHeight = params.getNodeHeight(nodeIndex)
    const targetRect = createExpandedNodeBounds(
      originX + targetDeltaX,
      originY + targetDeltaY,
      movingWidth,
      movingHeight,
    )

    for (const otherIndex of staticIndexes) {
      if (movingSet.has(otherIndex)) {
        continue
      }

      const [, , , [otherX, otherY]] = params.nodes[otherIndex]
      const otherWidth = params.getNodeWidth(otherIndex)
      const otherHeight = params.getNodeHeight(otherIndex)
      const otherRect = createExpandedNodeBounds(
        otherX,
        otherY,
        otherWidth,
        otherHeight,
      )

      if (!intersectsRect(targetRect, otherRect)) {
        continue
      }

      const leftX = otherX - movingWidth - NODE_SEPARATION_GAP
      const rightX = otherX + otherWidth + NODE_SEPARATION_GAP
      const topY = otherY - movingHeight - NODE_SEPARATION_GAP
      const bottomY = otherY + otherHeight + NODE_SEPARATION_GAP

      const deltaLeft = leftX - originX
      const deltaRight = rightX - originX
      const deltaTop = topY - originY
      const deltaBottom = bottomY - originY

      candidateMoves.set(`${deltaLeft}:${targetDeltaY}`, [deltaLeft, targetDeltaY])
      candidateMoves.set(`${deltaRight}:${targetDeltaY}`, [deltaRight, targetDeltaY])
      candidateMoves.set(`${targetDeltaX}:${deltaTop}`, [targetDeltaX, deltaTop])
      candidateMoves.set(`${targetDeltaX}:${deltaBottom}`, [targetDeltaX, deltaBottom])
    }
  }

  const rankedMoves = [...candidateMoves.values()].sort((left, right) =>
    scoreMove(right, targetDeltaX, targetDeltaY) - scoreMove(left, targetDeltaX, targetDeltaY),
  )

  for (const [candidateDeltaX, candidateDeltaY] of rankedMoves) {
    const changedX = candidateDeltaX !== targetDeltaX
    const changedY = candidateDeltaY !== targetDeltaY
    const jumpX = Math.abs(candidateDeltaX - targetDeltaX)
    const jumpY = Math.abs(candidateDeltaY - targetDeltaY)
    console.debug('[nodePlacement] magnet-threshold-check', {
      targetDeltaX,
      targetDeltaY,
      candidateDeltaX,
      candidateDeltaY,
      jumpX,
      jumpY,
      maxJump,
      changedAxis: changedX ? 'x' : changedY ? 'y' : 'none',
      comparedDistance: changedX ? jumpX : changedY ? jumpY : 0,
    })

    if (changedX && jumpX > maxJump) {
      continue
    }
    if (changedY && jumpY > maxJump) {
      continue
    }

    if (!wouldOverlapNodeGroup({ ...params, deltaX: candidateDeltaX, deltaY: candidateDeltaY })) {
      return [candidateDeltaX, candidateDeltaY] as [number, number]
    }
  }

  return null
}

function scoreMove(
  resolved: [number, number],
  targetX: number,
  targetY: number,
) {
  const [resolvedX, resolvedY] = resolved
  const errorX = targetX - resolvedX
  const errorY = targetY - resolvedY
  const distanceError = errorX * errorX + errorY * errorY
  const axisError = Math.abs(errorX) + Math.abs(errorY)

  return -(distanceError * 1000 + axisError)
}

function buildRingCandidates(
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

      candidates.push([baseX + stepX * dx, baseY + stepY * dy])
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

    const leftAxisBias = Math.abs(leftDx) + Math.abs(leftDy)
    const rightAxisBias = Math.abs(rightDx) + Math.abs(rightDy)
    if (leftAxisBias !== rightAxisBias) {
      return leftAxisBias - rightAxisBias
    }

    if (left[1] !== right[1]) {
      return left[1] - right[1]
    }

    return left[0] - right[0]
  })

  return candidates
}
