import type { SlotSide } from '../linkSlots'
import type { GraphLinkTuple } from '../model'
import type { SlotDragState } from '../slotDrag'
import { getLinkNodeSet } from '../utils'

export interface HoveredSlotLike {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
}

export interface EditorGraphViewState {
  connectedNodes: Set<number>
  connectedLinks: Set<number>
  hoveredLinkNodes: Set<number>
  hasContext: boolean
  isNodeSlotActive: (index: number) => boolean
  getNodeFlags: (index: number) => {
    isSelected: boolean
    isConnected: boolean
    isHovered: boolean
    isHoverLinked: boolean
  }
  getEdgeFlags: (index: number) => {
    isHighlighted: boolean
    isHovered: boolean
    isDimmed: boolean
    dashed: boolean
    animateDash: boolean
  }
  getSlotFlags: (index: number) => {
    isVisibleByNodeState: boolean
    hoveredLink: number | null
    hoveredSlot: { side: SlotSide, slotIndex: number } | null
    isDragTarget: (side: SlotSide, slotIndex: number) => boolean
    isEmptyHovered: (side: SlotSide, slotIndex: number) => boolean
  }
  getNodeRenderState: (index: number) => {
    frame: {
      isSelected: boolean
      isConnected: boolean
      isHovered: boolean
      isHoverLinked: boolean
    }
    slotsActive: boolean
    hoveredLink: number | null
    hoveredSlot: { side: SlotSide, slotIndex: number } | null
    dragTarget: { side: SlotSide, slotIndex: number } | null
  }
}

export function buildEditorGraphViewState(params: {
  selectedNodes: Set<number>
  selectedLink: number | null
  hoveredNode: number | null
  hoveredLink: number | null
  hoveredSlot: HoveredSlotLike | null
  slotDrag: SlotDragState | null
  disableSelectionEdgeContext?: boolean
  getNodeIndexAtPoint: (worldX: number, worldY: number, excludeNodeIndex: number) => number | null
  links: GraphLinkTuple[]
  getConnectedNodesForSelection: (selectedNodes: Set<number>) => Set<number>
  getConnectedLinksForSelection: (selectedNodes: Set<number>) => Set<number>
}) {
  const {
    selectedNodes,
    selectedLink,
    hoveredNode,
    hoveredLink,
    hoveredSlot,
    slotDrag,
    disableSelectionEdgeContext = false,
    getNodeIndexAtPoint,
    links,
    getConnectedNodesForSelection,
    getConnectedLinksForSelection,
  } = params

  const connectedNodes = disableSelectionEdgeContext
    ? new Set<number>()
    : selectedNodes.size
    ? getConnectedNodesForSelection(selectedNodes)
    : selectedLink !== null
      ? getLinkNodeSet(links[selectedLink])
      : new Set<number>()
  const connectedLinks = disableSelectionEdgeContext
    ? new Set<number>()
    : selectedNodes.size
    ? getConnectedLinksForSelection(selectedNodes)
    : new Set<number>()
  const hoveredLinkNodes = hoveredLink !== null
    ? getLinkNodeSet(links[hoveredLink])
    : new Set<number>()
  const hasSelectionContext = !disableSelectionEdgeContext && (selectedNodes.size > 0 || selectedLink !== null)
  const hasContext = hasSelectionContext || hoveredLink !== null
  const animateDashLinks = !disableSelectionEdgeContext && selectedNodes.size === 1 ? connectedLinks : null
  const slotDragHoveredNode = slotDrag
    ? getNodeIndexAtPoint(slotDrag.currentX, slotDrag.currentY, slotDrag.sourceNodeIndex)
    : null
  const isNodeSlotActive = (index: number) => {
    const isSelected = selectedNodes.has(index)
    const isConnected = connectedNodes.has(index)
    const isHovered = hoveredNode === index
    const isHoverLinked = hoveredLinkNodes.has(index)
    return (
      isSelected ||
      isConnected ||
      isHovered ||
      isHoverLinked ||
      slotDrag?.sourceNodeIndex === index ||
      slotDragHoveredNode === index
    )
  }

  return {
    connectedNodes,
    connectedLinks,
    hoveredLinkNodes,
    hasContext,
    isNodeSlotActive,
    getNodeFlags: (index) => ({
      isSelected: selectedNodes.has(index),
      isConnected: connectedNodes.has(index),
      isHovered: hoveredNode === index,
      isHoverLinked: hoveredLinkNodes.has(index),
    }),
    getEdgeFlags: (index) => {
      const isHighlighted = selectedLink !== null ? selectedLink === index : connectedLinks.has(index)
      const isHovered = hoveredLink === index
      const animateDash = isHovered ||
        selectedLink === index ||
        (selectedLink === null && hoveredLink === null && (animateDashLinks?.has(index) ?? false))

      return {
        isHighlighted,
        isHovered,
        isDimmed: hasSelectionContext && !isHighlighted && !isHovered,
        dashed: animateDash,
        animateDash,
      }
    },
    getSlotFlags: (index) => ({
      isVisibleByNodeState: isNodeSlotActive(index),
      hoveredLink,
      hoveredSlot: hoveredSlot?.nodeIndex === index
        ? { side: hoveredSlot.side, slotIndex: hoveredSlot.slotIndex }
        : null,
      isDragTarget: (side, slotIndex) =>
        slotDrag?.target?.nodeIndex === index &&
        slotDrag.target.side === side &&
        slotDrag.target.slotIndex === slotIndex,
      isEmptyHovered: (side, slotIndex) =>
        hoveredSlot?.nodeIndex === index &&
        hoveredSlot.side === side &&
        hoveredSlot.slotIndex === slotIndex,
    }),
    getNodeRenderState: (index) => {
      const dragTarget = slotDrag?.target?.nodeIndex === index
        ? { side: slotDrag.target.side, slotIndex: slotDrag.target.slotIndex }
        : null
      const hoveredSlotForNode = hoveredSlot?.nodeIndex === index
        ? { side: hoveredSlot.side, slotIndex: hoveredSlot.slotIndex }
        : null

      return {
        frame: {
          isSelected: selectedNodes.has(index),
          isConnected: connectedNodes.has(index),
          isHovered: hoveredNode === index,
          isHoverLinked: hoveredLinkNodes.has(index),
        },
        slotsActive: isNodeSlotActive(index),
        hoveredLink,
        hoveredSlot: hoveredSlotForNode,
        dragTarget,
      }
    },
  } satisfies EditorGraphViewState
}

export function areNodeRenderStatesEqual(
  left: ReturnType<EditorGraphViewState['getNodeRenderState']>,
  right: ReturnType<EditorGraphViewState['getNodeRenderState']>,
) {
  return (
    left.frame.isSelected === right.frame.isSelected &&
    left.frame.isConnected === right.frame.isConnected &&
    left.frame.isHovered === right.frame.isHovered &&
    left.frame.isHoverLinked === right.frame.isHoverLinked &&
    left.slotsActive === right.slotsActive &&
    left.hoveredLink === right.hoveredLink &&
    left.hoveredSlot?.side === right.hoveredSlot?.side &&
    left.hoveredSlot?.slotIndex === right.hoveredSlot?.slotIndex &&
    left.dragTarget?.side === right.dragTarget?.side &&
    left.dragTarget?.slotIndex === right.dragTarget?.slotIndex
  )
}
