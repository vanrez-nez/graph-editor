import type { GraphLinkTuple } from './model'
import type { SlotSide } from './linkSlots'
import { buildEditorGraphViewState } from './editorViewState'
import { getLinkNodeSet } from './utils'

export interface HoveredSlotState {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
}

export interface HighlightTargets {
  connectedNodes: Set<number>
  connectedLinks: Set<number>
  nodeAlphaTargets: Map<number, number>
  edgeAlphaTargets: Map<number, number>
}

function areNumberSetsEqual(left: Set<number>, right: Set<number>) {
  if (left.size !== right.size) {
    return false
  }

  for (const value of left) {
    if (!right.has(value)) {
      return false
    }
  }

  return true
}

function areNumberMapsEqual(left: Map<number, number>, right: Map<number, number>) {
  if (left.size !== right.size) {
    return false
  }

  for (const [key, value] of left) {
    if (right.get(key) !== value) {
      return false
    }
  }

  return true
}

export function getEffectiveSelectedNodeSet(
  selectedNodes: Set<number>,
  selectedNode: number | null,
) {
  if (selectedNodes.size) {
    return new Set(selectedNodes)
  }

  if (selectedNode !== null) {
    return new Set<number>([selectedNode])
  }

  return new Set<number>()
}

export function computeHighlightTargets(params: {
  selectedNodes: Set<number>
  selectedLink: number | null
  hoveredLink: number | null
  hoveredNode: number | null
  links: GraphLinkTuple[]
  nodeIndexes: Iterable<number>
  edgeIndexes: Iterable<number>
  dimNodeAlpha: number
  dimEdgeAlpha: number
  getConnectedNodesForSelection: (selectedNodes: Set<number>) => Set<number>
  getConnectedLinksForSelection: (selectedNodes: Set<number>) => Set<number>
}) {
  const {
    selectedNodes,
    selectedLink,
    hoveredLink,
    hoveredNode,
    links,
    nodeIndexes,
    edgeIndexes,
    dimNodeAlpha,
    dimEdgeAlpha,
    getConnectedNodesForSelection,
    getConnectedLinksForSelection,
  } = params

  const viewState = buildEditorGraphViewState({
    selectedNodes,
    selectedLink,
    hoveredNode,
    hoveredLink,
    hoveredSlot: null,
    slotDrag: null,
    getNodeIndexAtPoint: () => null,
    links,
    getConnectedNodesForSelection,
    getConnectedLinksForSelection,
  })
  const { connectedNodes, connectedLinks, hoveredLinkNodes } = viewState
  const hasNodeDimmingContext = selectedLink !== null || hoveredLink !== null

  const nodeAlphaTargets = new Map<number, number>()
  for (const index of nodeIndexes) {
    const { isSelected, isConnected, isHovered, isHoverLinked } = viewState.getNodeFlags(index)
    nodeAlphaTargets.set(
      index,
      !hasNodeDimmingContext || isSelected || isConnected || isHovered || isHoverLinked ? 1 : dimNodeAlpha,
    )
  }

  const edgeAlphaTargets = new Map<number, number>()
  for (const index of edgeIndexes) {
    const { isHighlighted, isHovered } = viewState.getEdgeFlags(index)
    edgeAlphaTargets.set(index, isHighlighted || isHovered ? 1 : dimEdgeAlpha)
  }

  return {
    connectedNodes,
    connectedLinks,
    nodeAlphaTargets,
    edgeAlphaTargets,
  } satisfies HighlightTargets
}

export function getAffectedNodeIndexesForHoveredLinkChange(
  previousLink: number | null,
  nextLink: number | null,
  links: GraphLinkTuple[],
) {
  const affected = new Set<number>()

  if (previousLink !== null) {
    for (const nodeIndex of getLinkNodeSet(links[previousLink])) {
      affected.add(nodeIndex)
    }
  }

  if (nextLink !== null) {
    for (const nodeIndex of getLinkNodeSet(links[nextLink])) {
      affected.add(nodeIndex)
    }
  }

  return affected
}

export function isSameHoveredSlot(
  current: HoveredSlotState | null,
  next: HoveredSlotState | null,
) {
  return (
    current?.nodeIndex === next?.nodeIndex &&
    current?.side === next?.side &&
    current?.slotIndex === next?.slotIndex
  )
}

export function areHighlightTargetsEqual(
  left: HighlightTargets,
  right: HighlightTargets,
) {
  return (
    areNumberSetsEqual(left.connectedNodes, right.connectedNodes) &&
    areNumberSetsEqual(left.connectedLinks, right.connectedLinks) &&
    areNumberMapsEqual(left.nodeAlphaTargets, right.nodeAlphaTargets) &&
    areNumberMapsEqual(left.edgeAlphaTargets, right.edgeAlphaTargets)
  )
}
