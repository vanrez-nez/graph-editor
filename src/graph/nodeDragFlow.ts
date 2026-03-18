import type { GraphLinkTuple, GraphNodeTuple } from './model'
import type { NodeDragState } from './interactionState'

export interface NodeDragPlan {
  positions: Map<number, [number, number]>
  affectedNodeIndexes: Set<number>
  priorityEdgeIndexes: Set<number>
}

export function buildNodeDragPlan(params: {
  dragState: NodeDragState
  worldX: number
  worldY: number
  nodes: GraphNodeTuple[]
  links: GraphLinkTuple[]
  outgoing: number[][]
  incoming: number[][]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
  snapCoordinate: (value: number) => number
  resolveNodeGroupMove: (
    nodeIndexes: number[],
    originPositions: Map<number, [number, number]>,
    deltaX: number,
    deltaY: number,
  ) => [number, number]
}) {
  const {
    dragState,
    worldX,
    worldY,
    nodes,
    links,
    outgoing,
    incoming,
    getNodeWidth,
    getNodeHeight,
    snapCoordinate,
    resolveNodeGroupMove,
  } = params
  const primaryWidth = getNodeWidth(dragState.nodeIndex)
  const primaryHeight = getNodeHeight(dragState.nodeIndex)

  const snappedCenterX = snapCoordinate(worldX)
  const snappedCenterY = snapCoordinate(worldY)
  const nextX = snappedCenterX - primaryWidth / 2
  const nextY = snappedCenterY - primaryHeight / 2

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
