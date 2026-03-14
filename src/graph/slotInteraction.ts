import { getNodeSide, SIDE_ORDER, type ConnectorAssignment, type LinkRole, type SlotSide } from './linkSlots'
import { getBorderSlotPosition } from './slotHitTesting'
import type { EdgeEndpoint } from './edgeRouting'
import type { GraphLinkTuple, GraphNodeTuple } from './model'
import type { SlotDragState, SlotEndpointAssignment } from './slotDrag'
import { parseColorValue } from './utils'

export function getDragTargetColor(relIndex: number, getRelationColor: (index: number) => number | string) {
  if (relIndex < 0) return 0x7bd0ff
  return parseColorValue(getRelationColor(relIndex))
}

export function findResolvedConnectorAssignment(
  assignments: Record<SlotSide, ConnectorAssignment[]>,
  otherNodeIndex: number,
  linkIndex: number,
  role: LinkRole,
) {
  for (const side of SIDE_ORDER) {
    const assignment = assignments[side].find((candidate) =>
      candidate.linkIndex === linkIndex &&
      candidate.role === role &&
      candidate.otherNodeIndex === otherNodeIndex,
    )
    if (assignment) {
      return assignment
    }
  }

  return null
}

export function getSlotAnchor(params: {
  nodes: GraphNodeTuple[]
  nodeIndex: number
  otherNodeIndex: number
  linkIndex: number
  role: LinkRole
  nodeWidth: number
  getNodeHeight: (index: number) => number
  getConnectorAssignments: (nodeIndex: number) => Record<SlotSide, ConnectorAssignment[]>
  getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
}) {
  const { nodes, nodeIndex, otherNodeIndex, linkIndex, role, nodeWidth, getNodeHeight, getConnectorAssignments, getRenderedSlotCount } = params
  const node = nodes[nodeIndex]
  if (!node) {
    throw new Error(`Missing node ${nodeIndex}.`)
  }

  const assignments = getConnectorAssignments(nodeIndex)
  const assignment = findResolvedConnectorAssignment(assignments, otherNodeIndex, linkIndex, role)
  const side = assignment?.side ?? getNodeSide(nodes, nodeIndex, otherNodeIndex, role, nodeWidth, getNodeHeight)
  const sideLinks = assignments[side]
  const sideIndex = SIDE_ORDER.indexOf(side)
  const slotCount = getRenderedSlotCount(sideIndex, sideLinks)
  const slotIndex = assignment?.slotIndex ?? 0
  const localPoint = getBorderSlotPosition(side, slotIndex, slotCount, getNodeHeight(nodeIndex))
  const [, , , [x, y]] = node

  return {
    x: x + localPoint.x,
    y: y + localPoint.y,
    side,
  } satisfies EdgeEndpoint
}

export function getFixedSlotEndpointAssignment(params: {
  dragState: SlotDragState
  link: GraphLinkTuple | null
  getConnectorAssignments: (nodeIndex: number) => Record<SlotSide, ConnectorAssignment[]>
}) {
  const { dragState, link, getConnectorAssignments } = params
  if (!link || dragState.linkIndex === null) {
    return null
  }

  const movedIsSource = dragState.role === 'source'
  const keptNodeIndex = movedIsSource ? link[2] : link[0]
  const otherNodeIndex = movedIsSource ? link[0] : link[2]
  const keptRole: LinkRole = movedIsSource ? 'target' : 'source'
  const keptAssignment = findResolvedConnectorAssignment(
    getConnectorAssignments(keptNodeIndex),
    otherNodeIndex,
    dragState.linkIndex,
    keptRole,
  )

  if (!keptAssignment) {
    return null
  }

  return {
    side: keptAssignment.side,
    slotIndex: keptAssignment.slotIndex,
  } satisfies SlotEndpointAssignment
}

export function getChangedSlotTargetNodeIndexes(
  previousTarget: { nodeIndex: number, side: SlotSide, slotIndex: number } | null,
  nextTarget: { nodeIndex: number, side: SlotSide, slotIndex: number } | null,
) {
  const changed = new Set<number>()

  if (
    previousTarget?.nodeIndex === nextTarget?.nodeIndex &&
    previousTarget?.side === nextTarget?.side &&
    previousTarget?.slotIndex === nextTarget?.slotIndex
  ) {
    return changed
  }

  if (previousTarget) {
    changed.add(previousTarget.nodeIndex)
  }
  if (nextTarget) {
    changed.add(nextTarget.nodeIndex)
  }

  return changed
}
