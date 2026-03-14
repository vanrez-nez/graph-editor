import { Rectangle } from 'pixi.js'
import type { GraphNodeTuple } from './model'

const NODE_SEPARATION_GAP = 32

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
}) {
  const { deltaX, deltaY } = params
  if (!wouldOverlapNodeGroup({ ...params, deltaX, deltaY })) {
    return [deltaX, deltaY]
  }

  let low = 0
  let high = 1
  let bestX = 0
  let bestY = 0

  for (let iteration = 0; iteration < 12; iteration += 1) {
    const mid = (low + high) / 2
    const testX = deltaX * mid
    const testY = deltaY * mid

    if (wouldOverlapNodeGroup({ ...params, deltaX: testX, deltaY: testY })) {
      high = mid
      continue
    }

    low = mid
    bestX = testX
    bestY = testY
  }

  return [bestX, bestY]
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
    return expandRect(
      new Rectangle(
        originX + deltaX,
        originY + deltaY,
        getNodeWidth(nodeIndex),
        getNodeHeight(nodeIndex),
      ),
      NODE_SEPARATION_GAP,
    )
  })

  for (const movingRect of movingBounds) {
    for (const index of indexes) {
      if (movingSet.has(index)) {
        continue
      }

      const [, , , [otherX, otherY]] = nodes[index]
      const otherBounds = expandRect(
        new Rectangle(otherX, otherY, getNodeWidth(index), getNodeHeight(index)),
        NODE_SEPARATION_GAP,
      )
      if (intersectsRect(movingRect, otherBounds)) {
        return true
      }
    }
  }

  return false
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
