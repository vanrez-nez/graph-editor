import type { GraphNodeTuple } from './model'

export interface NodeDragState {
  nodeIndex: number
  nodeIndexes: number[]
  pointerId: number
  startScreenX: number
  startScreenY: number
  pointerOffsetX: number
  pointerOffsetY: number
  originPositions: Map<number, [number, number]>
  moved: boolean
}

export interface PanState {
  pointerId: number
  startX: number
  startY: number
  viewX: number
  viewY: number
  moved: boolean
}

export interface MarqueeState {
  pointerId: number
  startX: number
  startY: number
  currentX: number
  currentY: number
  moved: boolean
  baseSelection: Set<number>
}

export function hasPointerMovedEnough(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  threshold: number,
) {
  return (
    Math.abs(currentX - startX) >= threshold ||
    Math.abs(currentY - startY) >= threshold
  )
}

export function createPanState(
  pointerId: number,
  startX: number,
  startY: number,
  viewX: number,
  viewY: number,
): PanState {
  return {
    pointerId,
    startX,
    startY,
    viewX,
    viewY,
    moved: false,
  }
}

export function createMarqueeState(
  pointerId: number,
  startX: number,
  startY: number,
  baseSelection: Set<number>,
): MarqueeState {
  return {
    pointerId,
    startX,
    startY,
    currentX: startX,
    currentY: startY,
    moved: false,
    baseSelection,
  }
}

export function createNodeDragState(params: {
  nodeIndex: number
  nodeIndexes: number[]
  pointerId: number
  startScreenX: number
  startScreenY: number
  startWorldX: number
  startWorldY: number
  nodes: GraphNodeTuple[]
}) {
  const { nodeIndex, nodeIndexes, pointerId, startScreenX, startScreenY, startWorldX, startWorldY, nodes } = params
  const primaryNode = nodes[nodeIndex]
  const [originX, originY] = primaryNode?.[3] ?? [startWorldX, startWorldY]

  return {
    nodeIndex,
    nodeIndexes,
    pointerId,
    startScreenX,
    startScreenY,
    pointerOffsetX: startWorldX - originX,
    pointerOffsetY: startWorldY - originY,
    originPositions: new Map(
      nodeIndexes.map((currentNodeIndex) => {
        const [, , , [x, y]] = nodes[currentNodeIndex]
        return [currentNodeIndex, [x, y] as [number, number]]
      }),
    ),
    moved: false,
  } satisfies NodeDragState
}

export function getCanvasCursor(params: {
  slotDragMoved: boolean
  dragMoved: boolean
  panMoved: boolean
  hasMarquee: boolean
  hasDrag: boolean
  hasPan: boolean
  spacePressed: boolean
}) {
  const { slotDragMoved, dragMoved, panMoved, hasMarquee, hasDrag, hasPan, spacePressed } = params

  if (slotDragMoved) {
    return 'crosshair'
  }

  if (dragMoved || panMoved) {
    return 'grabbing'
  }

  if (hasMarquee) {
    return 'crosshair'
  }

  if (hasDrag) {
    return 'grab'
  }

  if (hasPan || spacePressed) {
    return 'grab'
  }

  return 'default'
}

export function resolveNodeSelectionForDrag(params: {
  selectedNodes: Set<number>
  index: number
  shiftKey: boolean
}) {
  const { selectedNodes, index, shiftKey } = params
  const nextSelectedNodes = new Set(selectedNodes)
  const wasSelected = nextSelectedNodes.has(index)

  if (shiftKey) {
    nextSelectedNodes.add(index)
  } else if (!wasSelected || nextSelectedNodes.size <= 1) {
    nextSelectedNodes.clear()
    nextSelectedNodes.add(index)
  }

  return {
    selectedNodes: nextSelectedNodes,
    selectedNodeIndex: index,
  }
}
