export type SlotSide = 'top' | 'right' | 'bottom' | 'left'
export type LinkRole = 'source' | 'target'

export type LinkEndpointPointTuple = [side: SlotSide, slot: number]
export type LinkEndpointTuple = [source: LinkEndpointPointTuple | null, target: LinkEndpointPointTuple | null]

export interface LinkEndpointPreference {
  side: SlotSide
  slot: number
}

export interface LinkEndpointPreferences {
  source: LinkEndpointPreference | null
  target: LinkEndpointPreference | null
}

export interface ConnectorAssignment {
  linkIndex: number
  otherNodeIndex: number
  role: LinkRole
  side: SlotSide
  slotIndex: number
  pinnedSlot?: number
}

type NodeTupleLike = readonly [unknown, unknown, unknown, [x: number, y: number]]
type LinkTupleLike = readonly [from: number, rel: number, to: number, endpoints?: LinkEndpointTuple | null]

interface AssignmentSeed {
  linkIndex: number
  otherNodeIndex: number
  role: LinkRole
  preferredSide: SlotSide
  pinnedSlot?: number
}

interface BuildConnectorAssignmentsParams {
  nodeIndex: number
  nodes: NodeTupleLike[]
  links: LinkTupleLike[]
  outgoing: number[][]
  incoming: number[][]
  slotConfig: [number, number, number, number]
  nodeWidth: number
  getNodeHeight: (index: number) => number
}

export const SIDE_ORDER: SlotSide[] = ['top', 'right', 'bottom', 'left']

export function deserializeLinkEndpoints(endpoints?: LinkEndpointTuple | null): LinkEndpointPreferences {
  return {
    source: endpoints?.[0] ? { side: endpoints[0][0], slot: endpoints[0][1] } : null,
    target: endpoints?.[1] ? { side: endpoints[1][0], slot: endpoints[1][1] } : null,
  }
}

export function serializeLinkEndpoints(endpoints: LinkEndpointPreferences): LinkEndpointTuple | undefined {
  if (!endpoints.source && !endpoints.target) {
    return undefined
  }

  return [
    endpoints.source ? [endpoints.source.side, endpoints.source.slot] : null,
    endpoints.target ? [endpoints.target.side, endpoints.target.slot] : null,
  ]
}

export function normalizeLinkEndpointTuple(input: unknown, context: string): LinkEndpointTuple | undefined {
  if (input === undefined || input === null) {
    return undefined
  }
  if (!Array.isArray(input) || input.length < 2) {
    throw new Error(`${context} must be [[side, slot] | null, [side, slot] | null].`)
  }

  return [
    normalizeEndpointPoint(input[0], `${context}[0]`),
    normalizeEndpointPoint(input[1], `${context}[1]`),
  ]
}

export function getLinkEndpointPreferences(link: LinkTupleLike): LinkEndpointPreferences {
  return deserializeLinkEndpoints(link[3])
}

export function buildConnectorAssignments(params: BuildConnectorAssignmentsParams): Record<SlotSide, ConnectorAssignment[]> {
  const { nodeIndex, nodes, links, outgoing, incoming, slotConfig, nodeWidth, getNodeHeight } = params
  const assignments: AssignmentSeed[] = []

  for (const linkIndex of outgoing[nodeIndex] ?? []) {
    const [, , to] = links[linkIndex]
    const endpoint = getLinkEndpointPreferences(links[linkIndex]).source
    assignments.push({
      linkIndex,
      otherNodeIndex: to,
      role: 'source',
      preferredSide: endpoint?.side ?? getNodeSide(nodes, nodeIndex, to, 'source', nodeWidth, getNodeHeight),
      pinnedSlot: endpoint?.slot,
    })
  }

  for (const linkIndex of incoming[nodeIndex] ?? []) {
    const [from] = links[linkIndex]
    const endpoint = getLinkEndpointPreferences(links[linkIndex]).target
    assignments.push({
      linkIndex,
      otherNodeIndex: from,
      role: 'target',
      preferredSide: endpoint?.side ?? getNodeSide(nodes, nodeIndex, from, 'target', nodeWidth, getNodeHeight),
      pinnedSlot: endpoint?.slot,
    })
  }

  assignments.sort((left, right) => {
    if (left.preferredSide !== right.preferredSide) {
      return SIDE_ORDER.indexOf(left.preferredSide) - SIDE_ORDER.indexOf(right.preferredSide)
    }

    const leftOther = nodes[left.otherNodeIndex]
    const rightOther = nodes[right.otherNodeIndex]
    const leftValue = projectNodeForSide(leftOther, left.preferredSide, nodeWidth, getNodeHeight(left.otherNodeIndex))
    const rightValue = projectNodeForSide(rightOther, right.preferredSide, nodeWidth, getNodeHeight(right.otherNodeIndex))

    if (leftValue !== rightValue) {
      return leftValue - rightValue
    }
    if (left.role !== right.role) {
      return left.role === 'source' ? -1 : 1
    }
    return left.linkIndex - right.linkIndex
  })

  const groupedBySide: Record<SlotSide, ConnectorAssignment[]> = {
    top: [],
    right: [],
    bottom: [],
    left: [],
  }

  for (const assignment of assignments) {
    const side = assignment.pinnedSlot !== undefined
      ? assignment.preferredSide
      : pickConnectorSide(
          assignment.preferredSide,
          assignment.otherNodeIndex,
          nodeIndex,
          groupedBySide,
          slotConfig,
          nodes,
          nodeWidth,
          getNodeHeight,
        )

    groupedBySide[side].push({
      linkIndex: assignment.linkIndex,
      otherNodeIndex: assignment.otherNodeIndex,
      role: assignment.role,
      side,
      slotIndex: -1,
      pinnedSlot: assignment.pinnedSlot,
    })
  }

  return {
    top: assignConnectorSlots(nodeIndex, 'top', groupedBySide.top, slotConfig[0], nodes, nodeWidth, getNodeHeight),
    right: assignConnectorSlots(nodeIndex, 'right', groupedBySide.right, slotConfig[1], nodes, nodeWidth, getNodeHeight),
    bottom: assignConnectorSlots(nodeIndex, 'bottom', groupedBySide.bottom, slotConfig[2], nodes, nodeWidth, getNodeHeight),
    left: assignConnectorSlots(nodeIndex, 'left', groupedBySide.left, slotConfig[3], nodes, nodeWidth, getNodeHeight),
  }
}

export function getRenderedSlotCount(configuredSlots: number, assignments: ConnectorAssignment[]) {
  return Math.max(configuredSlots, assignments.length || 1)
}

export function getNodeSide(
  nodes: NodeTupleLike[],
  nodeIndex: number,
  otherNodeIndex: number,
  role: LinkRole,
  nodeWidth: number,
  getNodeHeight: (index: number) => number,
): SlotSide {
  const node = nodes[nodeIndex]
  const other = nodes[otherNodeIndex]
  if (!node || !other) {
    return 'right'
  }

  const [, , , [x, y]] = node
  const [, , , [otherX, otherY]] = other
  const centerX = x + nodeWidth / 2
  const centerY = y + getNodeHeight(nodeIndex) / 2
  const otherCenterX = otherX + nodeWidth / 2
  const otherCenterY = otherY + getNodeHeight(otherNodeIndex) / 2
  const deltaX = otherCenterX - centerX
  const deltaY = otherCenterY - centerY

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    if (role === 'source') {
      return deltaX >= 0 ? 'right' : 'left'
    }
    return deltaX >= 0 ? 'left' : 'right'
  }

  if (role === 'source') {
    return deltaY >= 0 ? 'bottom' : 'top'
  }
  return deltaY >= 0 ? 'top' : 'bottom'
}

function assignConnectorSlots(
  nodeIndex: number,
  side: SlotSide,
  assignments: ConnectorAssignment[],
  configuredSlots: number,
  nodes: NodeTupleLike[],
  nodeWidth: number,
  getNodeHeight: (index: number) => number,
) {
  const slotCount = Math.max(configuredSlots, assignments.length || 1)
  const pinned = assignments.filter((assignment) => assignment.pinnedSlot !== undefined)
  const unpinned = assignments.filter((assignment) => assignment.pinnedSlot === undefined)
  const resolved: ConnectorAssignment[] = []
  const usedSlots = new Set<number>()

  for (const assignment of pinned) {
    const slotIndex = clampSlotIndex(assignment.pinnedSlot!, slotCount)
    resolved.push({ ...assignment, slotIndex })
    usedSlots.add(slotIndex)
  }

  if (!unpinned.length) {
    return resolved.sort((left, right) => left.slotIndex - right.slotIndex)
  }

  const sources = unpinned
    .filter((assignment) => assignment.role === 'source')
    .sort((left, right) => compareConnectorAssignments(nodeIndex, side, left, right, nodes, nodeWidth, getNodeHeight))
  const targets = unpinned
    .filter((assignment) => assignment.role === 'target')
    .sort((left, right) => compareConnectorAssignments(nodeIndex, side, left, right, nodes, nodeWidth, getNodeHeight))

  const freeSlots: number[] = []
  for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
    if (!usedSlots.has(slotIndex)) {
      freeSlots.push(slotIndex)
    }
  }

  if (!sources.length || !targets.length) {
    const combined = [...sources, ...targets]
    combined.forEach((assignment, index) => {
      resolved.push({ ...assignment, slotIndex: freeSlots[index] ?? index })
    })
  } else {
    sources.forEach((assignment, index) => {
      resolved.push({ ...assignment, slotIndex: freeSlots[index] ?? index })
    })
    const targetStart = freeSlots.length - targets.length
    targets.forEach((assignment, index) => {
      resolved.push({
        ...assignment,
        slotIndex: freeSlots[targetStart + index] ?? (slotCount - targets.length + index),
      })
    })
  }

  return resolved.sort((left, right) => left.slotIndex - right.slotIndex)
}

function compareConnectorAssignments(
  nodeIndex: number,
  side: SlotSide,
  left: ConnectorAssignment,
  right: ConnectorAssignment,
  nodes: NodeTupleLike[],
  nodeWidth: number,
  getNodeHeight: (index: number) => number,
) {
  const leftOther = nodes[left.otherNodeIndex]
  const rightOther = nodes[right.otherNodeIndex]
  const leftValue = projectNodeForSide(leftOther, side, nodeWidth, getNodeHeight(left.otherNodeIndex))
  const rightValue = projectNodeForSide(rightOther, side, nodeWidth, getNodeHeight(right.otherNodeIndex))

  if (leftValue !== rightValue) {
    return leftValue - rightValue
  }

  const leftDistance = nodeDistanceScore(nodes[nodeIndex], leftOther, nodeWidth, getNodeHeight(nodeIndex), getNodeHeight(left.otherNodeIndex))
  const rightDistance = nodeDistanceScore(nodes[nodeIndex], rightOther, nodeWidth, getNodeHeight(nodeIndex), getNodeHeight(right.otherNodeIndex))
  if (leftDistance !== rightDistance) {
    return leftDistance - rightDistance
  }

  return left.linkIndex - right.linkIndex
}

function pickConnectorSide(
  preferredSide: SlotSide,
  otherNodeIndex: number,
  nodeIndex: number,
  current: Record<SlotSide, ConnectorAssignment[]>,
  slotConfig: [number, number, number, number],
  nodes: NodeTupleLike[],
  nodeWidth: number,
  getNodeHeight: (index: number) => number,
): SlotSide {
  const sidePriority = getSidePriority(preferredSide, nodeIndex, otherNodeIndex, nodes, nodeWidth, getNodeHeight)

  for (const side of sidePriority) {
    const capacity = slotConfig[SIDE_ORDER.indexOf(side)]
    if (current[side].length < capacity) {
      return side
    }
  }

  return sidePriority.reduce((bestSide, side) => {
    if (current[side].length < current[bestSide].length) {
      return side
    }
    return bestSide
  }, sidePriority[0])
}

function getSidePriority(
  preferredSide: SlotSide,
  nodeIndex: number,
  otherNodeIndex: number,
  nodes: NodeTupleLike[],
  nodeWidth: number,
  getNodeHeight: (index: number) => number,
) {
  const node = nodes[nodeIndex]
  const other = nodes[otherNodeIndex]
  if (!node || !other) {
    return [preferredSide, ...SIDE_ORDER.filter((side) => side !== preferredSide)]
  }

  const [, , , [x, y]] = node
  const [, , , [otherX, otherY]] = other
  const deltaX = otherX - x
  const deltaY = otherY - y
  const secondaryA: SlotSide =
    Math.abs(deltaX) >= Math.abs(deltaY)
      ? deltaY >= 0 ? 'bottom' : 'top'
      : deltaX >= 0 ? 'right' : 'left'
  const opposite = getOppositeSide(preferredSide)
  const secondaryB = getOppositeSide(secondaryA)

  return uniqueSides([preferredSide, secondaryA, secondaryB, opposite])
}

function projectNodeForSide(node: NodeTupleLike | undefined, side: SlotSide, nodeWidth: number, nodeHeight: number) {
  if (!node) {
    return 0
  }

  const [, , , [x, y]] = node
  if (side === 'left' || side === 'right') {
    return y + nodeHeight / 2
  }
  return x + nodeWidth / 2
}

function nodeDistanceScore(
  node: NodeTupleLike | undefined,
  other: NodeTupleLike | undefined,
  nodeWidth: number,
  nodeHeight: number,
  otherNodeHeight: number,
) {
  if (!node || !other) {
    return Infinity
  }

  const [, , , [x, y]] = node
  const [, , , [otherX, otherY]] = other
  const centerX = x + nodeWidth / 2
  const centerY = y + nodeHeight / 2
  const otherCenterX = otherX + nodeWidth / 2
  const otherCenterY = otherY + otherNodeHeight / 2
  return Math.abs(otherCenterX - centerX) + Math.abs(otherCenterY - centerY)
}

function getOppositeSide(side: SlotSide): SlotSide {
  switch (side) {
    case 'top':
      return 'bottom'
    case 'right':
      return 'left'
    case 'bottom':
      return 'top'
    case 'left':
      return 'right'
  }
}

function uniqueSides(sides: SlotSide[]) {
  return sides.filter((side, index) => sides.indexOf(side) === index)
}

function clampSlotIndex(slot: number, slotCount: number) {
  return Math.max(0, Math.min(slot, slotCount - 1))
}

function normalizeEndpointPoint(input: unknown, context: string): LinkEndpointPointTuple | null {
  if (input === undefined || input === null) {
    return null
  }
  if (!Array.isArray(input) || input.length < 2) {
    throw new Error(`${context} must be [side, slot] or null.`)
  }

  const side = input[0]
  const slot = input[1]
  if (!isSlotSide(side)) {
    throw new Error(`${context}[0] must be one of ${SIDE_ORDER.join(', ')}.`)
  }
  if (!Number.isInteger(slot) || slot < 0) {
    throw new Error(`${context}[1] must be a non-negative integer.`)
  }

  return [side, slot]
}

function isSlotSide(value: unknown): value is SlotSide {
  return typeof value === 'string' && SIDE_ORDER.includes(value as SlotSide)
}
