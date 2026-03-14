import { Rectangle } from 'pixi.js'
import { NODE_WIDTH, type GraphNodeTuple } from './model'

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
  originPositions: Map<number, [number, number]>
  deltaX: number
  deltaY: number
  nodes: GraphNodeTuple[]
  getNodeHeight: (index: number) => number
}) {
  const { deltaX, deltaY } = params
  const attempts: Array<[number, number]> = [
    [deltaX, deltaY],
    [deltaX, 0],
    [0, deltaY],
    [0, 0],
  ]

  for (const [attemptX, attemptY] of attempts) {
    if (!wouldOverlapNodeGroup({ ...params, deltaX: attemptX, deltaY: attemptY })) {
      return [attemptX, attemptY] as [number, number]
    }
  }

  return [0, 0] as [number, number]
}

export function wouldOverlapNodeGroup(params: {
  nodeIndexes: number[]
  originPositions: Map<number, [number, number]>
  deltaX: number
  deltaY: number
  nodes: GraphNodeTuple[]
  getNodeHeight: (index: number) => number
}) {
  const { nodeIndexes, originPositions, deltaX, deltaY, nodes, getNodeHeight } = params
  const movingSet = new Set(nodeIndexes)
  const movingBounds = nodeIndexes.map((nodeIndex) => {
    const [originX, originY] = originPositions.get(nodeIndex) ?? nodes[nodeIndex][3]
    return new Rectangle(
      originX + deltaX,
      originY + deltaY,
      NODE_WIDTH,
      getNodeHeight(nodeIndex),
    )
  })

  for (const movingRect of movingBounds) {
    for (let index = 0; index < nodes.length; index += 1) {
      if (movingSet.has(index)) {
        continue
      }

      const [, , , [otherX, otherY]] = nodes[index]
      const otherBounds = new Rectangle(otherX, otherY, NODE_WIDTH, getNodeHeight(index))
      if (intersectsRect(movingRect, otherBounds)) {
        return true
      }
    }
  }

  return false
}
