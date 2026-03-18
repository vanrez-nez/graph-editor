import type { GraphLinkTuple } from '../model'
import type { SlotSide } from '../linkSlots'
import { buildEditorGraphViewState } from './editorViewState'

export interface HoveredSlotState {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
}

export interface HighlightTargets {
  connectedNodes: Set<number>
  connectedLinks: Set<number>
  nodeAlphaTargets: Map<number, number>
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

export function computeHighlightTargets(params: {
  selectedNodes: Set<number>
  selectedLink: number | null
  hoveredLink: number | null
  hoveredNode: number | null
  disableSelectionEdgeContext?: boolean
  links: GraphLinkTuple[]
  nodeIndexes: Iterable<number>
  dimNodeAlpha: number
  getConnectedNodesForSelection: (selectedNodes: Set<number>) => Set<number>
  getConnectedLinksForSelection: (selectedNodes: Set<number>) => Set<number>
}) {
  const {
    selectedNodes,
    selectedLink,
    hoveredLink,
    hoveredNode,
    disableSelectionEdgeContext = false,
    links,
    nodeIndexes,
    dimNodeAlpha,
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
    disableSelectionEdgeContext,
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

  return {
    connectedNodes,
    connectedLinks,
    nodeAlphaTargets,
  } satisfies HighlightTargets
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
    areNumberMapsEqual(left.nodeAlphaTargets, right.nodeAlphaTargets)
  )
}
