import type { GraphLinkTuple, GraphNodeTuple } from './model'
import type { NodeDragState } from './interactionState'
import { snapValue } from './utils'

export interface NodeDragPlan {
  positions: Map<number, [number, number]>
  affectedNodeIndexes: Set<number>
  priorityEdgeIndexes: Set<number>
}

export function buildNodeDragPlan(params: {
  dragState: NodeDragState
  worldX: number
  worldY: number
  snapEnabled: boolean
  snapSize: number
  nodes: GraphNodeTuple[]
  links: GraphLinkTuple[]
  outgoing: number[][]
  incoming: number[][]
  resolveNodeGroupMove: (
    nodeIndexes: number[],
    originPositions: Map<number, [number, number]>,
    deltaX: number,
    deltaY: number,
  ) => [number, number]
}) {
  const { dragState, worldX, worldY, snapEnabled, snapSize, nodes, links, outgoing, incoming, resolveNodeGroupMove } = params

  let nextX = worldX - dragState.offsetX
  let nextY = worldY - dragState.offsetY

  if (snapEnabled) {
    nextX = snapValue(nextX, snapSize)
    nextY = snapValue(nextY, snapSize)
  }

  const [originPrimaryX, originPrimaryY] = dragState.originPositions.get(dragState.nodeIndex)
    ?? nodes[dragState.nodeIndex][3]
  const deltaX = nextX - originPrimaryX
  const deltaY = nextY - originPrimaryY
  const [resolvedDeltaX, resolvedDeltaY] = resolveNodeGroupMove(
    dragState.nodeIndexes,
    dragState.originPositions,
    deltaX,
    deltaY,
  )

  const positions = new Map<number, [number, number]>()
  const affectedNodeIndexes = new Set<number>()
  const priorityEdgeIndexes = new Set<number>()

  for (const nodeIndex of dragState.nodeIndexes) {
    const [originX, originY] = dragState.originPositions.get(nodeIndex) ?? nodes[nodeIndex][3]
    const resolvedX = originX + resolvedDeltaX
    const resolvedY = originY + resolvedDeltaY
    positions.set(nodeIndex, [resolvedX, resolvedY])
    affectedNodeIndexes.add(nodeIndex)

    for (const linkIndex of outgoing[nodeIndex] ?? []) {
      priorityEdgeIndexes.add(linkIndex)
      affectedNodeIndexes.add(links[linkIndex][2])
    }
    for (const linkIndex of incoming[nodeIndex] ?? []) {
      priorityEdgeIndexes.add(linkIndex)
      affectedNodeIndexes.add(links[linkIndex][0])
    }
  }

  return {
    positions,
    affectedNodeIndexes,
    priorityEdgeIndexes,
  } satisfies NodeDragPlan
}
