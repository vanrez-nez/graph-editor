import type { GraphLinkTuple } from './model'
import type { SlotSide } from './linkSlots'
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

  const hasContext = selectedNodes.size > 0 || selectedLink !== null || hoveredLink !== null
  const connectedNodes = selectedNodes.size
    ? getConnectedNodesForSelection(selectedNodes)
    : selectedLink !== null
      ? getLinkNodeSet(links[selectedLink])
      : new Set<number>()
  const hoveredLinkNodes = hoveredLink !== null
    ? getLinkNodeSet(links[hoveredLink])
    : new Set<number>()
  const connectedLinks = selectedNodes.size
    ? getConnectedLinksForSelection(selectedNodes)
    : new Set<number>()
  const hasNodeDimmingContext = selectedLink !== null || hoveredLink !== null

  const nodeAlphaTargets = new Map<number, number>()
  for (const index of nodeIndexes) {
    const isSelected = selectedNodes.has(index)
    const isConnected = connectedNodes.has(index)
    const isHovered = hoveredNode === index
    const isHoverLinked = hoveredLinkNodes.has(index)
    nodeAlphaTargets.set(
      index,
      !hasNodeDimmingContext || isSelected || isConnected || isHovered || isHoverLinked ? 1 : dimNodeAlpha,
    )
  }

  const edgeAlphaTargets = new Map<number, number>()
  for (const index of edgeIndexes) {
    const isHighlighted = selectedLink !== null
      ? selectedLink === index
      : connectedLinks.has(index)
    const isHovered = hoveredLink === index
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
