import { FederatedPointerEvent } from 'pixi.js'
import { createSlotDragState, type SlotDragState, type SlotEndpointAssignment } from '../slotDrag'
import {
  getNodeSide,
  SIDE_ORDER,
  type ConnectorAssignment,
  type LinkRole,
  type SlotSide,
} from '../linkSlots'
import {
  renderNodeFrameBackground,
  renderSlotMarkers,
  type NodeFrameStyle,
  type SlotMarkerState,
} from '../graphRendering'
import {
  createSlotHitArea,
  clearSlotLayer,
  type NodeView,
} from '../graphScene'
import type { EdgeEndpoint } from '../edgeRouting'
import {
  findNodeSlotDragTarget,
  findSlotPointerTarget,
  getBorderSlotPosition,
  getSlotHitSize,
  getUniformSlotMarkerSize,
  groupConnectorAssignmentsBySlot,
  type SlotDragTarget,
  type SlotPointerTarget,
} from '../slotHitTesting'
import type { GraphLinkTuple, GraphNodeTuple } from '../model'
import { NODE_WIDTH } from '../model'

export interface NodeSlotFlags {
  isVisibleByNodeState: boolean
  hoveredLink: number | null
  hoveredSlot: { side: SlotSide, slotIndex: number } | null
  isDragTarget: (side: SlotSide, slotIndex: number) => boolean
  isEmptyHovered: (side: SlotSide, slotIndex: number) => boolean
}

export interface GraphEditorNodeRenderParams {
  frameStyle: NodeFrameStyle
  slotsVisible: boolean
  slotHitAreasActive: boolean
  zoom: number
  minZoom: number
  sideAssignments: Record<SlotSide, ConnectorAssignment[]>
  slotFlags: NodeSlotFlags
  dragTargetColor: number
  inputConnectorColor: number | string
  outputConnectorColor: number | string
  getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
  onSlotPointerDown: (
    side: SlotSide,
    slotIndex: number,
    slotAssignments: ConnectorAssignment[],
    event: FederatedPointerEvent,
  ) => void
  onSlotPointerOver: (side: SlotSide, slotIndex: number) => void
  onSlotPointerOut: () => void
  onSlotPointerTap: (
    side: SlotSide,
    slotIndex: number,
    slotAssignments: ConnectorAssignment[],
    event: FederatedPointerEvent,
  ) => void
}

export class GraphEditorSlots {
  private readonly selectionCycle = new Map<string, number>()

  constructor(private readonly view: NodeView) {}

  render(params: GraphEditorNodeRenderParams) {
    const {
      frameStyle,
      slotsVisible,
      slotHitAreasActive,
      zoom,
      minZoom,
      sideAssignments,
      slotFlags,
      dragTargetColor,
      inputConnectorColor,
      outputConnectorColor,
      getRenderedSlotCount,
      onSlotPointerDown,
      onSlotPointerOver,
      onSlotPointerOut,
      onSlotPointerTap,
    } = params

    renderNodeFrameBackground(this.view.frame, this.view.height, frameStyle, this.view.width)

    if (zoom >= minZoom) {
      renderSlotMarkers(this.view.frame, this.createMarkers({
        sideAssignments,
        slotFlags,
        dragTargetColor,
        inputConnectorColor,
        outputConnectorColor,
        getRenderedSlotCount,
        slotsVisible,
      }))
    }

    if (this.view.slotsActive !== slotHitAreasActive) {
      this.view.slotsActive = slotHitAreasActive
      this.renderHitAreas({
        active: slotHitAreasActive,
        sideAssignments,
        getRenderedSlotCount,
        onSlotPointerDown,
        onSlotPointerOver,
        onSlotPointerOut,
        onSlotPointerTap,
      })
    }
  }

  getPointerTarget(
    localX: number,
    localY: number,
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number,
  ): SlotPointerTarget | null {
    if (!this.view.slotsActive) {
      return null
    }

    return findSlotPointerTarget({
      localX,
      localY,
      nodeHeight: this.view.height,
      sideAssignments,
      getRenderedSlotCount,
    })
  }

  beginDrag(params: {
    nodeIndex: number
    side: SlotSide
    slotIndex: number
    slotAssignments: ConnectorAssignment[]
    pointerId: number
    selectedLinkIndex: number | null
    nodeX: number
    nodeY: number
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
    fallbackRelationIndex: number
    getRelationIndex: (linkIndex: number) => number
  }) {
    const {
      nodeIndex,
      side,
      slotIndex,
      slotAssignments,
      pointerId,
      selectedLinkIndex,
      nodeX,
      nodeY,
      sideAssignments,
      getRenderedSlotCount,
      fallbackRelationIndex,
      getRelationIndex,
    } = params

    const anchor = this.resolveAnchor({
      side,
      slotIndex,
      nodeX,
      nodeY,
      sideAssignments,
      getRenderedSlotCount,
    })
    const assignmentsAtSource = this.resolveSlotAssignments(side, slotIndex, sideAssignments, slotAssignments)
    const assignment = this.pickDraggedAssignment(assignmentsAtSource, selectedLinkIndex)
    const role: LinkRole = assignment
      ? assignment.role
      : (side === 'left' || side === 'top' ? 'target' : 'source')
    const linkIndex = assignment?.linkIndex ?? null
    const relIndex = linkIndex !== null
      ? getRelationIndex(linkIndex)
      : fallbackRelationIndex

    return createSlotDragState({
      pointerId,
      sourceNodeIndex: nodeIndex,
      sourceSide: side,
      sourceSlotIndex: slotIndex,
      role,
      linkIndex,
      relIndex,
      anchorX: anchor.x,
      anchorY: anchor.y,
    })
  }

  resolveAnchor(params: {
    side: SlotSide
    slotIndex: number
    nodeX: number
    nodeY: number
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
  }) {
    const sideIndex = SIDE_ORDER.indexOf(params.side)
    const slotCount = params.getRenderedSlotCount(sideIndex, params.sideAssignments[params.side])
    const localPoint = getBorderSlotPosition(params.side, params.slotIndex, slotCount, this.view.height)

    return {
      x: params.nodeX + localPoint.x,
      y: params.nodeY + localPoint.y,
    }
  }

  resolveLinkEndpoint(params: {
    nodes: GraphNodeTuple[]
    nodeIndex: number
    otherNodeIndex: number
    linkIndex: number
    role: LinkRole
    nodeX: number
    nodeY: number
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
    getNodeHeight: (index: number) => number
  }) {
    const assignment = this.findResolvedAssignment(
      params.sideAssignments,
      params.otherNodeIndex,
      params.linkIndex,
      params.role,
    )
    const side = assignment?.side ?? getNodeSide(
      params.nodes,
      params.nodeIndex,
      params.otherNodeIndex,
      params.role,
      NODE_WIDTH,
      params.getNodeHeight,
    )
    const sideAssignments = params.sideAssignments[side]
    const sideIndex = SIDE_ORDER.indexOf(side)
    const slotCount = params.getRenderedSlotCount(sideIndex, sideAssignments)
    const slotIndex = assignment?.slotIndex ?? 0
    const localPoint = getBorderSlotPosition(side, slotIndex, slotCount, this.view.height)

    return {
      x: params.nodeX + localPoint.x,
      y: params.nodeY + localPoint.y,
      side,
    } satisfies EdgeEndpoint
  }

  resolveFixedEndpointAssignment(
    dragState: SlotDragState,
    link: GraphLinkTuple | null,
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
  ) {
    if (!link || dragState.linkIndex === null) {
      return null
    }

    const movedIsSource = dragState.role === 'source'
    const keptNodeIndex = movedIsSource ? link[2] : link[0]
    const otherNodeIndex = movedIsSource ? link[0] : link[2]
    const keptRole: LinkRole = movedIsSource ? 'target' : 'source'

    if (keptNodeIndex !== dragState.sourceNodeIndex) {
      const assignment = this.findResolvedAssignment(sideAssignments, otherNodeIndex, dragState.linkIndex, keptRole)
      return assignment
        ? { side: assignment.side, slotIndex: assignment.slotIndex } satisfies SlotEndpointAssignment
        : null
    }

    return null
  }

  findDragTarget(params: {
    nodeIndex: number
    nodeX: number
    nodeY: number
    worldX: number
    worldY: number
    dragLinkIndex: number | null
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
  }) {
    return findNodeSlotDragTarget({
      nodeIndex: params.nodeIndex,
      nodeX: params.nodeX,
      nodeY: params.nodeY,
      nodeHeight: this.view.height,
      worldX: params.worldX,
      worldY: params.worldY,
      dragLinkIndex: params.dragLinkIndex,
      sideAssignments: params.sideAssignments,
      getRenderedSlotCount: params.getRenderedSlotCount,
    })
  }

  containsExpandedBounds(worldX: number, worldY: number, nodeX: number, nodeY: number) {
    return !(
      worldX < nodeX - 24 ||
      worldX > nodeX + this.view.width + 24 ||
      worldY < nodeY - 24 ||
      worldY > nodeY + this.view.height + 24
    )
  }

  cycleSelectedConnection(side: SlotSide, slotIndex: number, assignments: ConnectorAssignment[]) {
    if (!assignments.length) {
      return null
    }

    const cycleKey = `${side}:${slotIndex}`
    const nextIndex = (this.selectionCycle.get(cycleKey) ?? 0) % assignments.length
    const assignment = assignments[nextIndex]
    this.selectionCycle.set(cycleKey, (nextIndex + 1) % assignments.length)
    return assignment.linkIndex
  }

  private resolveSlotAssignments(
    side: SlotSide,
    slotIndex: number,
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
    fallbackAssignments: ConnectorAssignment[],
  ) {
    if (fallbackAssignments.length > 0) {
      return fallbackAssignments
    }

    const grouped = groupConnectorAssignmentsBySlot(sideAssignments[side])
    return grouped.get(slotIndex) ?? []
  }

  private pickDraggedAssignment(assignments: ConnectorAssignment[], selectedLinkIndex: number | null) {
    if (!assignments.length) {
      return null
    }

    if (selectedLinkIndex !== null) {
      const selectedAssignment = assignments.find((assignment) => assignment.linkIndex === selectedLinkIndex)
      if (selectedAssignment) {
        return selectedAssignment
      }
    }

    return assignments[0] ?? null
  }

  private findResolvedAssignment(
    assignments: Record<SlotSide, ConnectorAssignment[]>,
    otherNodeIndex: number,
    linkIndex: number,
    role: LinkRole,
  ) {
    for (const side of SIDE_ORDER) {
      const assignment = assignments[side].find((candidate) =>
        candidate.linkIndex === linkIndex &&
        candidate.role === role &&
        candidate.otherNodeIndex === otherNodeIndex
      )
      if (assignment) {
        return assignment
      }
    }

    return null
  }

  private createMarkers(params: {
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    slotFlags: NodeSlotFlags
    dragTargetColor: number
    inputConnectorColor: number | string
    outputConnectorColor: number | string
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
    slotsVisible: boolean
  }) {
    const {
      sideAssignments,
      slotFlags,
      dragTargetColor,
      inputConnectorColor,
      outputConnectorColor,
      getRenderedSlotCount,
      slotsVisible,
    } = params

    const markers: SlotMarkerState[] = []
    const slotCounts = {
      top: getRenderedSlotCount(0, sideAssignments.top),
      right: getRenderedSlotCount(1, sideAssignments.right),
      bottom: getRenderedSlotCount(2, sideAssignments.bottom),
      left: getRenderedSlotCount(3, sideAssignments.left),
    } satisfies Record<SlotSide, number>
    const markerSize = getUniformSlotMarkerSize(slotCounts, this.view.height)

    SIDE_ORDER.forEach((side) => {
      const assignments = sideAssignments[side]
      const slotCount = slotCounts[side]

      if (slotsVisible) {
        for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
          const point = getBorderSlotPosition(side, slotIndex, slotCount, this.view.height)
          const isDragTarget = slotFlags.isDragTarget(side, slotIndex)
          const isEmptyHovered = !isDragTarget && slotFlags.isEmptyHovered(side, slotIndex)

          markers.push({
            side,
            slotIndex,
            x: point.x,
            y: point.y,
            size: markerSize,
            isDragTarget,
            isEmptyHovered,
            isVisibleByNodeState: slotFlags.isVisibleByNodeState,
            assignments: [],
            hoveredLink: slotFlags.hoveredLink,
            hoveredSlot: slotFlags.hoveredSlot,
            dragTargetColor,
            inputConnectorColor,
            outputConnectorColor,
          })
        }
      }

      assignments.forEach((assignment) => {
        const point = getBorderSlotPosition(side, assignment.slotIndex, slotCount, this.view.height)
        const existingMarker = markers.find((marker) => marker.slotIndex === assignment.slotIndex && marker.side === side)
        if (existingMarker) {
          existingMarker.assignments.push({
            role: assignment.role,
            linkIndex: assignment.linkIndex,
            slotIndex: assignment.slotIndex,
          })
          return
        }

        markers.push({
          side,
          slotIndex: assignment.slotIndex,
          x: point.x,
          y: point.y,
          size: markerSize,
          isDragTarget: false,
          isEmptyHovered: false,
          isVisibleByNodeState: slotFlags.isVisibleByNodeState,
          assignments: [{
            role: assignment.role,
            linkIndex: assignment.linkIndex,
            slotIndex: assignment.slotIndex,
          }],
          hoveredLink: slotFlags.hoveredLink,
          hoveredSlot: slotFlags.hoveredSlot,
          dragTargetColor,
          inputConnectorColor,
          outputConnectorColor,
        })
      })
    })

    return markers
  }

  private renderHitAreas(params: {
    active: boolean
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
    onSlotPointerDown: (
      side: SlotSide,
      slotIndex: number,
      slotAssignments: ConnectorAssignment[],
      event: FederatedPointerEvent,
    ) => void
    onSlotPointerOver: (side: SlotSide, slotIndex: number) => void
    onSlotPointerOut: () => void
    onSlotPointerTap: (
      side: SlotSide,
      slotIndex: number,
      slotAssignments: ConnectorAssignment[],
      event: FederatedPointerEvent,
    ) => void
  }) {
    clearSlotLayer(this.view)

    if (!params.active) {
      return
    }

    const slotCounts = {
      top: params.getRenderedSlotCount(0, params.sideAssignments.top),
      right: params.getRenderedSlotCount(1, params.sideAssignments.right),
      bottom: params.getRenderedSlotCount(2, params.sideAssignments.bottom),
      left: params.getRenderedSlotCount(3, params.sideAssignments.left),
    } satisfies Record<SlotSide, number>
    const markerSize = getUniformSlotMarkerSize(slotCounts, this.view.height)

    SIDE_ORDER.forEach((side) => {
      const assignments = params.sideAssignments[side]
      const slotCount = slotCounts[side]
      const grouped = groupConnectorAssignmentsBySlot(assignments)

      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const slotAssignments = grouped.get(slotIndex) ?? []
        const point = getBorderSlotPosition(side, slotIndex, slotCount, this.view.height)
        const hitSize = getSlotHitSize(markerSize)
        const hit = createSlotHitArea({
          pointX: point.x,
          pointY: point.y,
          hitSize,
          slotAssignments,
          onPointerDown: (event) => params.onSlotPointerDown(side, slotIndex, slotAssignments, event),
          onPointerOver: () => params.onSlotPointerOver(side, slotIndex),
          onPointerOut: params.onSlotPointerOut,
          onPointerTap: (event) => params.onSlotPointerTap(side, slotIndex, slotAssignments, event),
        })
        this.view.slotLayer.addChild(hit)
      }
    })
  }
}
