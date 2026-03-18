import { SIDE_ORDER, type ConnectorAssignment, type SlotSide } from './linkSlots'
import { NODE_HEIGHT, NODE_WIDTH } from './model'
import { getSlotAxisMetrics } from './slotGeometry'
import { clamp } from './utils'

const SLOT_HIT_PADDING = 12
const SLOT_HIT_MIN_SIZE = 16
const SLOT_DRAG_SNAP_MARGIN = 24

export interface SlotPointerTarget {
  side: SlotSide
  slotIndex: number
  assignments: ConnectorAssignment[]
}

export interface SlotDragTarget {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
  x: number
  y: number
}

export function groupConnectorAssignmentsBySlot(assignments: ConnectorAssignment[]) {
  const grouped = new Map<number, ConnectorAssignment[]>()

  assignments.forEach((assignment) => {
    const slotAssignments = grouped.get(assignment.slotIndex) ?? []
    slotAssignments.push(assignment)
    grouped.set(assignment.slotIndex, slotAssignments)
  })

  return grouped
}

export function getBorderSlotPosition(
  side: SlotSide,
  slotIndex: number,
  slotCount: number,
  nodeHeight = NODE_HEIGHT,
) {
  const metrics = getSlotAxisMetrics(side, slotCount, NODE_WIDTH, nodeHeight)
  const offset = metrics.padding + metrics.step * (clamp(slotIndex, 0, metrics.slotCount - 1) + 0.5)

  switch (side) {
    case 'top':
      return { x: offset, y: 0 }
    case 'right':
      return { x: NODE_WIDTH, y: offset }
    case 'bottom':
      return { x: offset, y: nodeHeight }
    case 'left':
      return { x: 0, y: offset }
  }
}

export function getUniformSlotMarkerSize(
  slotCounts: Record<SlotSide, number>,
  nodeHeight = NODE_HEIGHT,
) {
  const tightestStep = SIDE_ORDER.reduce((smallestStep, side) => {
    const { step } = getSlotAxisMetrics(side, slotCounts[side], NODE_WIDTH, nodeHeight)
    return Math.min(smallestStep, step)
  }, Number.POSITIVE_INFINITY)

  return clamp(Math.floor(tightestStep * 0.55), 6, 16)
}

export function getSlotHitSize(markerSize: number) {
  return Math.max(SLOT_HIT_MIN_SIZE, markerSize + SLOT_HIT_PADDING)
}

export function findSlotPointerTarget(params: {
  localX: number
  localY: number
  nodeHeight: number
  sideAssignments: Record<SlotSide, ConnectorAssignment[]>
  getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
}) {
  const { localX, localY, nodeHeight, sideAssignments, getRenderedSlotCount } = params
  const slotCounts = getRenderedSlotCounts(sideAssignments, getRenderedSlotCount)
  const markerSize = getUniformSlotMarkerSize(slotCounts, nodeHeight)

  for (let sideIndex = 0; sideIndex < SIDE_ORDER.length; sideIndex += 1) {
    const side = SIDE_ORDER[sideIndex]
    const assignments = sideAssignments[side]
    const slotCount = slotCounts[side]
    const hitSize = getSlotHitSize(markerSize)
    const grouped = groupConnectorAssignmentsBySlot(assignments)

    for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
      const point = getBorderSlotPosition(side, slotIndex, slotCount, nodeHeight)
      if (!isInsideSlotHitBox(localX, localY, point.x, point.y, hitSize)) {
        continue
      }

      return {
        side,
        slotIndex,
        assignments: grouped.get(slotIndex) ?? [],
      } satisfies SlotPointerTarget
    }
  }

  return null
}

export function findNodeSlotDragTarget(params: {
  nodeIndex: number
  nodeX: number
  nodeY: number
  nodeHeight: number
  worldX: number
  worldY: number
  dragLinkIndex: number | null
  sideAssignments: Record<SlotSide, ConnectorAssignment[]>
  getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
}) {
  const {
    nodeIndex,
    nodeX,
    nodeY,
    nodeHeight,
    worldX,
    worldY,
    dragLinkIndex,
    sideAssignments,
    getRenderedSlotCount,
  } = params
  const slotCounts = getRenderedSlotCounts(sideAssignments, getRenderedSlotCount)
  const markerSize = getUniformSlotMarkerSize(slotCounts, nodeHeight)

  if (
    worldX < nodeX - SLOT_DRAG_SNAP_MARGIN ||
    worldX > nodeX + NODE_WIDTH + SLOT_DRAG_SNAP_MARGIN ||
    worldY < nodeY - SLOT_DRAG_SNAP_MARGIN ||
    worldY > nodeY + nodeHeight + SLOT_DRAG_SNAP_MARGIN
  ) {
    return null
  }

  for (let sideIndex = 0; sideIndex < SIDE_ORDER.length; sideIndex += 1) {
    const side = SIDE_ORDER[sideIndex]
    const assignments = sideAssignments[side]
    const slotCount = slotCounts[side]
    const hitSize = getSlotHitSize(markerSize)
    const occupiedSlots = new Set<number>()

    assignments.forEach((assignment) => {
      if (assignment.linkIndex !== dragLinkIndex) {
        occupiedSlots.add(assignment.slotIndex)
      }
    })

    for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
      const point = getBorderSlotPosition(side, slotIndex, slotCount, nodeHeight)
      const slotX = nodeX + point.x
      const slotY = nodeY + point.y

      if (!isInsideSlotHitBox(worldX, worldY, slotX, slotY, hitSize)) {
        continue
      }

      if (occupiedSlots.has(slotIndex)) {
        continue
      }

      return {
        nodeIndex,
        side,
        slotIndex,
        x: slotX,
        y: slotY,
      } satisfies SlotDragTarget
    }
  }

  return null
}

function isInsideSlotHitBox(
  pointX: number,
  pointY: number,
  slotX: number,
  slotY: number,
  hitSize: number,
) {
  return (
    Math.abs(pointX - slotX) <= hitSize / 2 &&
    Math.abs(pointY - slotY) <= hitSize / 2
  )
}

function getRenderedSlotCounts(
  sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
  getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number,
) {
  return {
    top: getRenderedSlotCount(0, sideAssignments.top),
    right: getRenderedSlotCount(1, sideAssignments.right),
    bottom: getRenderedSlotCount(2, sideAssignments.bottom),
    left: getRenderedSlotCount(3, sideAssignments.left),
  } satisfies Record<SlotSide, number>
}
