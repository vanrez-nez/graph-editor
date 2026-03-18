import {
  Application,
  Container,
  FederatedPointerEvent,
  Graphics,
  Rectangle,
  TextStyle,
} from 'pixi.js'
import { GraphLink, GraphNode, GraphStore, NODE_HEIGHT, NODE_MAX_HEIGHT, NODE_WIDTH, type GraphNodeTuple } from './model'
import {
  SIDE_ORDER,
  buildConnectorAssignments,
  getRenderedSlotCount as resolveRenderedSlotCount,
  type ConnectorAssignment,
  type LinkRole,
  type SlotSide,
} from './linkSlots'
import {
  buildPreviewRouteSegments,
  routeEdgeSegments,
  type EdgeEndpoint,
} from './edgeRouting'
import { createEdgeHitArea } from './edgeHitArea'
import {
  createSlotDragState,
  getDraggedExistingLinkEndpoints,
  resolveSlotDragResolution,
  shouldStartSlotDrag,
  type SlotDragState,
  type SlotEndpointAssignment,
} from './slotDrag'
import {
  getBorderSlotPosition,
  getSlotHitSize,
  getSlotMarkerSize,
  groupConnectorAssignmentsBySlot,
  type SlotDragTarget,
  type SlotPointerTarget,
} from './slotHitTesting'
import {
  type OverlapState,
  createInitialOverlapState,
  buildSegmentRegistry,
  groupByCoordinate,
  detectCollisions,
  computeOffsetPlans,
  applyOffsetPlans,
} from './overlap'
import {
  intersectsRect,
  resolveNodeGroupMove,
} from './nodePlacement'
import {
  getConnectedLinksForSelection,
  getConnectedNodesForSelection,
  getMarqueeSelection,
} from './selection'
import {
  computeHighlightTargets,
  getAffectedNodeIndexesForHoveredLinkChange,
  getEffectiveSelectedNodeSet,
  isSameHoveredSlot,
  type HoveredSlotState,
} from './highlightState'
import {
  getFitViewForNodes,
  getMarqueeWorldRect,
  getScreenRect,
  getVisibleWorldBounds,
  screenToWorld,
  worldToScreen,
  zoomViewAtPoint,
} from './viewport'
import { getVisibleGridStep } from './grid'
import {
  computeEdgeRenderStyle,
  computeNodeFrameStyle,
  renderEdgeSegments,
  renderNodeFrameBackground,
  renderPreviewSegments,
  renderSlotMarkers,
  type SlotMarkerState,
} from './graphRendering'
import {
  clearSlotLayer,
  createEdgeView,
  createNodeView,
  createSlotHitArea,
  destroyEdgeView,
  destroyNodeView,
  type EdgeView,
  type NodeView,
} from './graphScene'
import {
  createMarqueeState,
  createNodeDragState,
  createPanState,
  hasPointerMovedEnough,
  resolveNodeSelectionForDrag,
  type MarqueeState,
  type NodeDragState,
  type PanState,
} from './interactionState'
import {
  beginNodePointerInteraction,
  beginStagePointerInteraction,
  canHoverInteractionTarget,
  createEditorInteractionActor,
  finishMarqueeInteraction,
  finishNodeDragInteraction,
  finishPanInteraction,
  finishSlotDragInteraction,
  getCursorForInteractionState,
  getInteractionKind,
  getMarqueeState,
  getNodeSlotInteractivity,
  getNodeDragState,
  getPanState,
  getSlotDragState,
  isShortcutAllowedForInteraction,
  resetInteraction,
  shouldClearSelectionOnPanPointerUp,
  shouldClearSelectionOnStagePointerDown,
  updateMarqueeInteraction,
  updateNodeDragInteraction,
  updatePanInteraction,
  updateSlotDragInteraction,
  type EditorInteractionActor,
  type EditorInteractionState,
} from './editorInteractionMachine'
import { buildNodeDragPlan } from './nodeDragFlow'
import {
  getChangedSlotTargetNodeIndexes,
  getDragTargetColor,
  getFixedSlotEndpointAssignment,
  getSlotAnchor,
} from './slotInteraction'
import {
  buildSliceGraph,
  buildSlicePositions,
  type SliceGraphData,
} from './slice'
import { runGraphLayoutAlgorithm, type GraphLayoutAlgorithmId } from './layout'
import { clamp, getLinkNodeSet } from './utils'

const WORLD_PADDING = 160
const EDGE_THICKNESS = 4
const EDGE_MIN_SCREEN_PX = 2
const EDGE_MAX_SCREEN_PX = 6
const BACKGROUND_MIN_SCREEN_STEP = 18
const MIN_ZOOM = 0.2
const MAX_ZOOM = 2.5
const DRAG_THRESHOLD = 5
const EDGE_ROUTE_BUDGET_MS = 4
const EDGE_ROUTE_MAX_PER_FRAME = 8
const VIEW_ANIMATION_MS = 220
const DASH_CYCLE = 24
const DASH_SPEED = 0.06
const ALPHA_LERP_SPEED = 0.18
const ALPHA_EPSILON = 0.005
const DIM_NODE_ALPHA = 0.35
const DIM_EDGE_ALPHA = 0.25
const EDGE_HIT_TOLERANCE = 10

const TITLE_STYLE = new TextStyle({
  fontFamily: 'Menlo, Monaco, Consolas, monospace',
  fontSize: 16,
  fill: 0xf7f8fb,
  fontWeight: '700',
  wordWrap: true,
  wordWrapWidth: NODE_WIDTH - 24,
})

const TITLE_MIN_SCREEN_PX = 9
const TITLE_WRAP_WIDTH = NODE_WIDTH - 24
const TITLE_SCALE_LEVELS: Array<[zoomThreshold: number, scale: number]> = [
  [0.5625, 1],
  [0.375, 1.5],
  [0, 2.5],
]
const INPUT_SLOT_COLOR = 0xd76c6c
const OUTPUT_SLOT_COLOR = 0x4fd487

interface ViewAnimation {
  startedAt: number
  durationMs: number
  fromX: number
  fromY: number
  fromZoom: number
  toX: number
  toY: number
  toZoom: number
}

interface EditorCallbacks {
  onSelectionChange?: () => void
  onGraphChange?: () => void
  onDragStart?: () => void
  onDragMove?: () => void
  onNodeContextMenu?: (payload: { nodeIndex: number, clientX: number, clientY: number }) => void
  onSliceChange?: (payload: { active: boolean, rootCount: number, visibleCount: number }) => void
}

interface SliceState extends SliceGraphData {
  rootNodeIndexes: number[]
  nodesByIndex: Map<number, GraphNode>
  connectorsByIndex: Map<number, GraphLink>
  previousView: { viewX: number, viewY: number, zoom: number }
}

export class GraphEditor {
  readonly app: Application

  private store: GraphStore
  private readonly callbacks: EditorCallbacks
  private readonly background = new Graphics()
  private readonly world = new Container()
  private readonly marqueeOverlay = new Graphics()
  private readonly edgeLayer = new Container()
  private readonly nodeLayer = new Container()
  private readonly nodeViews = new Map<number, NodeView>()
  private readonly edgeViews = new Map<number, EdgeView>()
  private readonly connectorAssignments = new Map<number, Record<SlotSide, ConnectorAssignment[]>>()
  private readonly slotSelectionCycle = new Map<string, number>()
  private readonly queuedEdges: number[] = []
  private readonly queuedEdgeSet = new Set<number>()
  private readonly selectedNodes = new Set<number>()
  private sliceState: SliceState | null = null
  private hoveredNode: number | null = null
  private hoveredLink: number | null = null
  private hoveredSlot: HoveredSlotState | null = null
  private readonly interactionActor: EditorInteractionActor = createEditorInteractionActor()
  private interactionState: EditorInteractionState = this.interactionActor.getSnapshot()
  private readonly interactionSubscription: { unsubscribe(): void }
  private readonly dragPreview = new Graphics()
  private viewAnimation: ViewAnimation | null = null
  private pendingViewSyncFrame: number | null = null
  private spacePressed = false
  private viewX = 0
  private viewY = 0
  private zoom = 1
  private detailMode = 0
  private overlapState: OverlapState = createInitialOverlapState()
  private overlapDirty = false
  private dashOffset = 0
  private readonly nodeAlphaTargets = new Map<number, number>()
  private readonly edgeAlphaTargets = new Map<number, number>()

  constructor(app: Application, store: GraphStore, callbacks: EditorCallbacks = {}) {
    this.app = app
    this.store = store
    this.callbacks = callbacks
    this.interactionSubscription = this.interactionActor.subscribe((snapshot) => {
      this.interactionState = snapshot
    })

    this.app.stage.eventMode = 'static'
    this.app.stage.hitArea = this.app.screen

    this.background.eventMode = 'none'
    this.world.eventMode = 'passive'

    this.app.stage.addChild(this.background)
    this.app.stage.addChild(this.world)
    this.app.stage.addChild(this.marqueeOverlay)
    this.world.addChild(this.edgeLayer)
    this.world.addChild(this.dragPreview)
    this.world.addChild(this.nodeLayer)

    this.installInteraction()
    this.setStore(store)
    this.app.ticker.add(this.processEdgeWork)
    this.app.ticker.add(this.processOverlapWork)
    this.app.ticker.add(this.processViewAnimation)
    this.app.ticker.add(this.processDashAnimation)
    this.app.ticker.add(this.processAlphaAnimation)
    this.app.ticker.add(this.processTransformGuard)
    this.updateCanvasCursor()
    window.addEventListener('resize', this.handleResize)
    this.app.canvas.addEventListener('wheel', this.handleWheel, { passive: false })
    this.app.canvas.addEventListener('contextmenu', this.handleCanvasContextMenu)
  }

  private get dragState() {
    return getNodeDragState(this.interactionState)
  }

  private get panState() {
    return getPanState(this.interactionState)
  }

  private get marqueeState() {
    return getMarqueeState(this.interactionState)
  }

  private get slotDragState() {
    return getSlotDragState(this.interactionState)
  }

  setStore(store: GraphStore) {
    this.store = store
    this.sliceState = null
    this.cancelPendingViewSync()
    this.selectedNodes.clear()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncViewTo(this.getFitView())
    this.refreshHighlights()
    this.emitSliceChange()
  }

  rebuild() {
    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.selectedNodes.clear()
    this.syncSliceState()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncView()
    this.refreshHighlights()
    this.refreshVisibility()
    this.emitSliceChange()
  }

  get selectedNodeCount() {
    return this.selectedNodes.size
  }

  get sliceActive() {
    return this.sliceState !== null
  }

  get sliceVisibleNodeCount() {
    return this.sliceState?.visibleNodeIndexes.length ?? 0
  }

  get sliceRootCount() {
    return this.sliceState?.rootNodeIndexes.length ?? 0
  }

  fitToGraph() {
    this.animateToView(this.getFitView())
  }

  fitToNodes(nodeIndexes: Iterable<number>, maxZoom = 1.1) {
    const normalized = Array.from(
      new Set(
        [...nodeIndexes].filter((nodeIndex) => this.getVisibleNodeIndexes().includes(nodeIndex)),
      ),
    )

    if (!normalized.length) {
      return
    }

    this.animateToView(this.getFitViewForNodes(normalized, maxZoom))
  }

  zoomIn() {
    this.animateZoomAt(this.app.screen.width / 2, this.app.screen.height / 2, this.zoom * 1.15)
  }

  zoomOut() {
    this.animateZoomAt(this.app.screen.width / 2, this.app.screen.height / 2, this.zoom / 1.15)
  }

  selectAllNodes() {
    const visibleNodeIndexes = this.getVisibleNodeIndexes()
    this.applyNodeSelection(
      visibleNodeIndexes,
      visibleNodeIndexes.length ? visibleNodeIndexes[visibleNodeIndexes.length - 1] : null,
    )
  }

  clearSelection() {
    this.clearSelectionState()
  }

  openSlice(nodeIndexes: number[]) {
    const rootNodeIndexes = nodeIndexes
      .filter((nodeIndex, index) =>
        this.store.nodes[nodeIndex] &&
        nodeIndexes.indexOf(nodeIndex) === index,
      )

    if (!rootNodeIndexes.length) {
      return
    }

    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.resetInteractionState()
    this.applyNodeSelection(rootNodeIndexes, rootNodeIndexes[rootNodeIndexes.length - 1] ?? null, false)
    const nextSlice = buildSliceGraph({
      rootNodeIndexes,
      nodes: this.store.nodes,
      links: this.store.links,
      outgoing: this.store.outgoing,
      incoming: this.store.incoming,
    })
    const nodesByIndex = new Map<number, GraphNode>()
    for (const nodeIndex of nextSlice.visibleNodeIndexes) {
      const node = this.store.nodes[nodeIndex]
      if (node) {
        nodesByIndex.set(nodeIndex, new GraphNode(nodeIndex, node))
      }
    }
    const connectorsByIndex = new Map<number, GraphLink>()
    for (const linkIndex of nextSlice.visibleLinkIndexes) {
      const link = this.store.links[linkIndex]
      if (link) {
        connectorsByIndex.set(linkIndex, new GraphLink(linkIndex, link))
      }
    }
    this.sliceState = {
      ...nextSlice,
      rootNodeIndexes,
      nodesByIndex,
      connectorsByIndex,
      previousView: this.getViewState(),
    }
    this.syncSliceState(true)
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncViewTo(this.getFitView())
    this.refreshHighlights()
    this.refreshVisibility()
    this.emitSliceChange()
  }

  closeSlice() {
    const previousView = this.sliceState?.previousView ?? this.getViewState()
    if (!this.sliceState) {
      return false
    }
    let changed = false
    for (const sliceNode of this.sliceState.nodesByIndex.values()) {
      if (sliceNode.applyContentToStore(this.store)) {
        changed = true
      }
    }

    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.resetInteractionState()
    this.sliceState = null
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncViewTo(previousView)
    this.refreshHighlights()
    this.refreshVisibility()
    this.emitSliceChange()
    return changed
  }

  applySliceLayout(algorithmId: GraphLayoutAlgorithmId, nodeIndexes?: Iterable<number>) {
    if (!this.sliceState) {
      return false
    }

    const targetNodeIndexes = Array.from(
      new Set(
        nodeIndexes
          ? [...nodeIndexes].filter((nodeIndex) => this.sliceState?.visibleNodeSet.has(nodeIndex))
          : this.sliceState.visibleNodeIndexes,
      ),
    ).sort((left, right) => left - right)

    if (targetNodeIndexes.length === 0) {
      return false
    }

    const localIndexByGlobal = new Map<number, number>()
    targetNodeIndexes.forEach((nodeIndex, localIndex) => {
      localIndexByGlobal.set(nodeIndex, localIndex)
    })

    const positions = runGraphLayoutAlgorithm(algorithmId, {
      nodes: targetNodeIndexes.map((nodeIndex, localIndex) => {
        const [x, y] = this.getNodePosition(nodeIndex)
        const size = this.getNodeLayoutSize(nodeIndex)
        return {
          index: localIndex,
          x,
          y,
          width: size.width,
          height: size.height,
        }
      }),
      links: this.sliceState.visibleLinkIndexes.flatMap((linkIndex) => {
        const link = this.store.links[linkIndex]
        if (!link) {
          return []
        }

        const from = localIndexByGlobal.get(link[0])
        const to = localIndexByGlobal.get(link[2])
        if (from === undefined || to === undefined) {
          return []
        }

        return [{ from, to }]
      }),
      gapX: 140,
      gapY: 80,
      clusterGapX: 240,
      clusterGapY: 200,
    })

    for (const [localIndex, [x, y]] of positions) {
      const nodeIndex = targetNodeIndexes[localIndex]
      if (nodeIndex === undefined) {
        continue
      }

      const [resolvedX, resolvedY] = this.store.resolveNodePosition(x, y)
      this.sliceState.nodesByIndex.get(nodeIndex)?.setPosition(resolvedX, resolvedY)
    }

    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.refreshHighlights()
    this.refreshVisibility()
    this.fitToNodes(targetNodeIndexes)
    return true
  }

  getNodeData(index: number) {
    if (!this.sliceState) {
      return this.store.nodes[index] ?? null
    }

    return this.sliceState.nodesByIndex.get(index)?.toTuple() ?? this.store.nodes[index] ?? null
  }

  updateSliceNodeDraft(index: number, patch: { id?: string, title?: string, description?: string }) {
    if (!this.sliceState) {
      return false
    }

    const node = this.sliceState.nodesByIndex.get(index)
    if (!node) {
      return false
    }

    if (patch.id !== undefined) {
      node.id = patch.id
    }
    if (patch.title !== undefined) {
      node.title = patch.title
    }
    if (patch.description !== undefined) {
      node.description = patch.description
    }

    this.refreshNode(index)
    return true
  }

  refreshNode(index: number) {
    const node = this.getGraphNodes()[index]
    const view = this.nodeViews.get(index)
    if (!node || !view) {
      return
    }

    const [, title] = node
    const [x, y] = this.getNodePosition(index)
    view.container.position.set(x, y)
    this.invalidateNodeTransform(index)
    view.title.text = title
    this.invalidateConnectorAssignments(index)
    this.updateNodeLayout(index)
    this.redrawNodeFrame(index)
    for (const linkIndex of this.getOutgoingLinks()[index] ?? []) {
      this.enqueueEdgeRoute(linkIndex, true)
    }
    for (const linkIndex of this.getIncomingLinks()[index] ?? []) {
      this.enqueueEdgeRoute(linkIndex, true)
    }
    this.refreshVisibility()
  }

  rebuildEdges() {
    if (this.sliceState) {
      this.rebuild()
      return
    }

    for (const view of this.edgeViews.values()) {
      view.graphics.destroy()
    }
    this.edgeViews.clear()
    this.connectorAssignments.clear()
    this.queuedEdges.length = 0
    this.queuedEdgeSet.clear()
    this.overlapState = createInitialOverlapState()
    this.overlapDirty = false
    this.hoveredLink = null
    this.edgeLayer.removeChildren()
    this.buildEdges()
    this.refreshHighlights()
    this.refreshVisibility()
  }

  refreshHighlights() {
    const selectedNodes = this.getSelectedNodeSet()
    const targets = computeHighlightTargets({
      selectedNodes,
      selectedLink: this.store.selectedLink,
      hoveredLink: this.hoveredLink,
      hoveredNode: this.hoveredNode,
      links: this.store.links,
      nodeIndexes: this.nodeViews.keys(),
      edgeIndexes: this.edgeViews.keys(),
      dimNodeAlpha: DIM_NODE_ALPHA,
      dimEdgeAlpha: DIM_EDGE_ALPHA,
      getConnectedNodesForSelection: (nodes) => this.getConnectedNodesForSelection(nodes),
      getConnectedLinksForSelection: (nodes) => this.getConnectedLinksForSelection(nodes),
    })

    for (const index of this.nodeViews.keys()) {
      this.redrawNodeFrame(index)
      this.nodeAlphaTargets.set(index, targets.nodeAlphaTargets.get(index) ?? 1)
    }
    for (const index of this.edgeViews.keys()) {
      this.redrawEdge(index)
      this.edgeAlphaTargets.set(index, targets.edgeAlphaTargets.get(index) ?? 1)
    }
  }

  destroy() {
    this.cancelPendingViewSync()
    this.dragPreview.clear()
    resetInteraction(this.interactionActor)
    this.interactionSubscription.unsubscribe()
    this.interactionActor.stop()
    this.app.ticker.remove(this.processEdgeWork)
    this.app.ticker.remove(this.processOverlapWork)
    this.app.ticker.remove(this.processViewAnimation)
    this.app.ticker.remove(this.processDashAnimation)
    this.app.ticker.remove(this.processAlphaAnimation)
    this.app.canvas.removeEventListener('wheel', this.handleWheel)
    this.app.canvas.removeEventListener('contextmenu', this.handleCanvasContextMenu)
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('pointerup', this.handleWindowPointerUp)
  }

  private clearScene() {
    for (const view of this.nodeViews.values()) {
      destroyNodeView(view)
    }
    for (const view of this.edgeViews.values()) {
      destroyEdgeView(view)
    }
    this.nodeViews.clear()
    this.edgeViews.clear()
    this.nodeAlphaTargets.clear()
    this.edgeAlphaTargets.clear()
    this.connectorAssignments.clear()
    this.queuedEdges.length = 0
    this.queuedEdgeSet.clear()
    this.overlapState = createInitialOverlapState()
    this.overlapDirty = false
    this.marqueeOverlay.clear()
    this.dragPreview.clear()
    resetInteraction(this.interactionActor)
    this.nodeLayer.removeChildren()
    this.edgeLayer.removeChildren()
  }

  private buildNodes() {
    for (const index of this.getVisibleNodeIndexes()) {
      const [, titleValue] = this.getGraphNodes()[index]
      const [x, y] = this.getNodePosition(index)
      const view = createNodeView({
        index,
        title: titleValue,
        x,
        y,
        titleStyle: TITLE_STYLE,
        onContextMenu: (event) => {
          this.stopViewAnimation()
          this.applyNodeSelection([index], index)

          const rect = this.app.canvas.getBoundingClientRect()
          this.callbacks.onNodeContextMenu?.({
            nodeIndex: index,
            clientX: rect.left + event.global.x,
            clientY: rect.top + event.global.y,
          })
        },
        onPointerDown: (event, localX, localY) => {
          event.stopPropagation()
          const slotTarget = this.getSlotPointerTarget(index, localX, localY)
          const selection = resolveNodeSelectionForDrag({
            selectedNodes: this.selectedNodes,
            index,
            shiftKey: event.shiftKey,
          })
          const drag = this.createNodeDragState(index, event, [...selection.selectedNodes])
          const slotDrag = slotTarget
            ? this.createSlotDragState(index, slotTarget.side, slotTarget.slotIndex, slotTarget.assignments, event)
            : null
          const action = beginNodePointerInteraction(this.interactionActor, { drag, slotDrag })
          if (action === 'node-drag') {
            this.stopViewAnimation()
            this.applyNodeSelection(selection.selectedNodes, selection.selectedNodeIndex)
          } else if (action === 'slot-drag' && slotDrag) {
            if (slotDrag.linkIndex !== null) {
              this.applyLinkSelection(slotDrag.linkIndex)
            }
          }
          this.updateCanvasCursor()
        },
        onPointerEnter: () => {
          this.setHoveredNode(index)
        },
        onPointerMove: (_event, localX, localY) => {
          const slotTarget = this.getSlotPointerTarget(index, localX, localY)
          if (slotTarget) {
            this.setHoveredSlot({ nodeIndex: index, side: slotTarget.side, slotIndex: slotTarget.slotIndex })
          } else if (this.hoveredSlot?.nodeIndex === index) {
            this.setHoveredSlot(null)
          }
        },
        onPointerLeave: () => {
          if (this.hoveredSlot?.nodeIndex === index) {
            this.setHoveredSlot(null)
          }
          this.setHoveredNode(null)
        },
        onDoubleTap: (event) => {
          event.stopPropagation()
          this.focusNode(index)
        },
      })

      this.nodeViews.set(index, view)
      this.nodeLayer.addChild(view.container)
      this.updateNodeLayout(index)
      this.redrawNodeFrame(index)
    }
  }

  private buildEdges() {
    for (const index of this.getVisibleLinkIndexes()) {
      const view = createEdgeView({
        index,
        onHoverStart: () => {
          this.setHoveredLink(index)
        },
        onHoverEnd: () => {
          this.setHoveredLink(null)
        },
        onPointerDown: (event) => {
          event.stopPropagation()
          this.applyLinkSelection(index)
        },
        onDoubleTap: (event) => {
          event.stopPropagation()
          this.focusLink(index)
        },
      })

      this.edgeViews.set(index, view)
      this.edgeLayer.addChild(view.graphics)
      this.enqueueEdgeRoute(index)
    }
  }

  private redrawNodeFrame(index: number) {
    const view = this.nodeViews.get(index)
    if (!view) {
      return
    }
    const nodeHeight = view.height
    const hoveredLinkNodes = this.hoveredLink !== null
      ? getLinkNodeSet(this.store.links[this.hoveredLink])
      : new Set<number>()
    const selectedNodes = this.getSelectedNodeSet()

    const connectedNodes = selectedNodes.size
      ? this.getConnectedNodesForSelection(selectedNodes)
      : this.store.selectedLink !== null
        ? getLinkNodeSet(this.store.links[this.store.selectedLink])
        : new Set<number>()
    const isSelected = selectedNodes.has(index)
    const isConnected = connectedNodes.has(index)
    const isHovered = this.hoveredNode === index
    const isHoverLinked = hoveredLinkNodes.has(index)
    const frameStyle = computeNodeFrameStyle({
      isSelected,
      isConnected,
      isHovered,
      isHoverLinked,
    })

    renderNodeFrameBackground(view.frame, nodeHeight, frameStyle, this.getNodeWidth(index))
    const { slotsVisible, slotHitAreasActive } = getNodeSlotInteractivity(
      this.interactionState,
      frameStyle.slotsActive,
    )
    this.drawSlotMarkers(index, view.frame, slotsVisible)
    if (view.slotsActive !== slotHitAreasActive) {
      view.slotsActive = slotHitAreasActive
      this.redrawSlotHitAreas(index, slotHitAreasActive)
    }

    view.title.visible = true

  }

  private redrawSlotHitAreas(index: number, active: boolean) {
    const view = this.nodeViews.get(index)
    if (!view) {
      return
    }

    clearSlotLayer(view)

    if (!active) {
      return
    }

    const sideAssignments = this.getConnectorAssignments(index)

    SIDE_ORDER.forEach((side, sideIndex) => {
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, this.getNodeHeight(index))
      const grouped = groupConnectorAssignmentsBySlot(assignments)

      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const slotAssignments = grouped.get(slotIndex) ?? []
        const point = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(index))
        const hitSize = getSlotHitSize(markerSize)
        const hit = createSlotHitArea({
          pointX: point.x,
          pointY: point.y,
          hitSize,
          slotAssignments,
          onPointerDown: (event) => {
            const slotDrag = this.createSlotDragState(index, side, slotIndex, slotAssignments, event)
            if (beginNodePointerInteraction(this.interactionActor, {
              drag: this.createNodeDragState(index, event),
              slotDrag,
            }) === 'slot-drag') {
              if (slotDrag.linkIndex !== null) {
                this.applyLinkSelection(slotDrag.linkIndex)
              }
              this.updateCanvasCursor()
            }
          },
          onPointerOver: () => {
            this.setHoveredSlot({ nodeIndex: index, side, slotIndex })
          },
          onPointerOut: () => {
            this.setHoveredSlot(null)
          },
          onPointerTap: (_event) => {
            if (!this.slotDragState?.moved) {
              this.selectSlotConnection(index, side, slotIndex, slotAssignments)
            }
          },
        })
        view.slotLayer.addChild(hit)
      }
    })
  }

  private redrawEdge(index: number, recomputeRoute = false) {
    const link = this.store.links[index]
    const view = this.edgeViews.get(index)
    if (!link || !view) {
      return
    }

    for (const child of view.graphics.removeChildren()) {
      child.destroy()
    }
    view.graphics.clear()

    view.graphics.visible = true

    const [fromIndex, relIndex, toIndex] = link
    const fromNode = this.store.nodes[fromIndex]
    const toNode = this.store.nodes[toIndex]
    if (!fromNode || !toNode) {
      return
    }

    const dragEndpoints = this.getActiveDraggedLinkEndpoints(index)
    const sourceSlot = dragEndpoints?.source ?? this.getSlotAnchor(fromIndex, toIndex, index, 'source')
    const targetSlot = dragEndpoints?.target ?? this.getSlotAnchor(toIndex, fromIndex, index, 'target')

    if (recomputeRoute || dragEndpoints !== null || !view.segments.length) {
      const routeNodes = this.getRouteNodes()
      view.segments = routeEdgeSegments({
        source: sourceSlot,
        target: targetSlot,
        nodes: routeNodes.nodes,
        linkCount: this.getVisibleLinkIndexes().length,
        getNodeHeight: (nodeIndex) => routeNodes.getNodeHeight(nodeIndex),
      })
    }
    const segments = view.segments
    view.graphics.hitArea = createEdgeHitArea(segments, EDGE_HIT_TOLERANCE)

    const selectedNodes = this.getSelectedNodeSet()
    const selectedLink = this.store.selectedLink
    const hoveredLink = this.hoveredLink
    const connectedLinks = selectedNodes.size ? this.getConnectedLinksForSelection(selectedNodes) : new Set<number>()
    const relationColor = this.store.getRelationColor(relIndex)
    const isHighlighted = selectedLink !== null ? selectedLink === index : connectedLinks.has(index)
    const isHovered = hoveredLink === index
    const hasContext = selectedLink !== null || hoveredLink !== null || selectedNodes.size > 0
    const dashed = isHovered ||
      selectedLink === index ||
      (selectedLink === null && hoveredLink === null && selectedNodes.size === 1 && connectedLinks.has(index))
    const edgeStyle = computeEdgeRenderStyle({
      zoom: this.zoom,
      relationColor,
      isHighlighted,
      isHovered,
      hasContext,
      dashed,
    })
    const renderState = renderEdgeSegments(view.graphics, segments, edgeStyle, this.dashOffset)
    view.bounds = renderState.bounds
  }

  private installInteraction() {
    this.app.stage.on('pointerdown', this.handleStagePointerDown)
    this.app.stage.on('pointertap', this.handleStagePointerTap)
    this.app.stage.on('pointerup', this.handlePointerUp)
    this.app.stage.on('pointerupoutside', this.handlePointerUp)
    this.app.stage.on('globalpointermove', this.handlePointerMove)
    window.addEventListener('pointerup', this.handleWindowPointerUp)
  }

  private createNodeDragState(index: number, event: FederatedPointerEvent, nodeIndexes = [...this.selectedNodes]) {
    const worldPoint = this.screenToWorld(event.global.x, event.global.y)
    return createNodeDragState({
      nodeIndex: index,
      nodeIndexes,
      pointerId: event.pointerId,
      startScreenX: event.global.x,
      startScreenY: event.global.y,
      worldX: worldPoint.x,
      worldY: worldPoint.y,
      nodes: this.getGraphNodes(),
    })
  }

  private createSlotDragState(
    nodeIndex: number,
    side: SlotSide,
    slotIndex: number,
    slotAssignments: ConnectorAssignment[],
    event: FederatedPointerEvent,
  ) {
    const [nx, ny] = this.getNodePosition(nodeIndex)
    const sideIndex = SIDE_ORDER.indexOf(side)
    const allAssignments = this.getConnectorAssignments(nodeIndex)
    const slotCount = this.getRenderedSlotCount(sideIndex, allAssignments[side])
    const localPoint = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(nodeIndex))
    const anchorX = nx + localPoint.x
    const anchorY = ny + localPoint.y

    const slotAssignmentsAtSource = this.getSlotAssignmentsForSource(nodeIndex, side, slotIndex, slotAssignments)
    const assignment = this.getDraggedSlotAssignment(slotAssignmentsAtSource)
    const role: LinkRole = assignment
      ? assignment.role
      : (side === 'left' || side === 'top' ? 'target' : 'source')
    const linkIndex = assignment?.linkIndex ?? null
    const relIndex = linkIndex !== null
      ? this.store.links[linkIndex][1]
      : (this.store.relationTypes[0] ? 0 : -1)

    return createSlotDragState({
      pointerId: event.pointerId,
      sourceNodeIndex: nodeIndex,
      sourceSide: side,
      sourceSlotIndex: slotIndex,
      role,
      linkIndex,
      relIndex,
      anchorX,
      anchorY,
    })
  }

  private getSlotAssignmentsForSource(
    nodeIndex: number,
    side: SlotSide,
    slotIndex: number,
    fallbackAssignments: ConnectorAssignment[],
  ) {
    if (fallbackAssignments.length > 0) {
      return fallbackAssignments
    }

    const grouped = groupConnectorAssignmentsBySlot(this.getConnectorAssignments(nodeIndex)[side])
    return grouped.get(slotIndex) ?? []
  }

  private getDraggedSlotAssignment(assignments: ConnectorAssignment[]) {
    if (!assignments.length) {
      return null
    }

    const selectedLink = this.store.selectedLink
    if (selectedLink !== null) {
      const selectedAssignment = assignments.find((assignment) => assignment.linkIndex === selectedLink)
      if (selectedAssignment) {
        return selectedAssignment
      }
    }

    return assignments[0] ?? null
  }

  private getSlotPointerTarget(nodeIndex: number, localX: number, localY: number): SlotPointerTarget | null {
    const view = this.nodeViews.get(nodeIndex)
    if (!view || !view.slotsActive) {
      return null
    }
    const nodeHeight = this.getNodeHeight(nodeIndex)
    const sideAssignments = this.getConnectorAssignments(nodeIndex)

    for (let sideIndex = 0; sideIndex < SIDE_ORDER.length; sideIndex += 1) {
      const side = SIDE_ORDER[sideIndex]
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, nodeHeight)
      const hitSize = getSlotHitSize(markerSize)
      const grouped = groupConnectorAssignmentsBySlot(assignments)

      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const point = getBorderSlotPosition(side, slotIndex, slotCount, nodeHeight)
        if (
          Math.abs(localX - point.x) > hitSize / 2 ||
          Math.abs(localY - point.y) > hitSize / 2
        ) {
          continue
        }

        return {
          side,
          slotIndex,
          assignments: grouped.get(slotIndex) ?? [],
        }
      }
    }

    return null
  }

  private readonly handleStagePointerDown = (event: FederatedPointerEvent) => {
    if (event.target !== this.app.stage) {
      return
    }

    this.stopViewAnimation()
    const action = beginStagePointerInteraction(this.interactionActor, {
      spacePressed: this.spacePressed,
      pan: createPanState(
        event.pointerId,
        event.global.x,
        event.global.y,
        this.viewX,
        this.viewY,
      ),
      marquee: createMarqueeState(
        event.pointerId,
        event.global.x,
        event.global.y,
        event.shiftKey ? new Set(this.selectedNodes) : new Set<number>(),
      ),
    })
    if (action === null) {
      return
    }

    if (shouldClearSelectionOnStagePointerDown(action, event.shiftKey)) {
      this.clearSelectionState()
    }
    if (action === 'marquee') {
      this.drawMarquee()
    }
    this.updateCanvasCursor()
  }

  private readonly handleStagePointerTap = (event: FederatedPointerEvent) => {
    if (event.detail < 2 || event.target !== this.app.stage) {
      return
    }

    this.animateToView(this.getFitView())
  }

  private readonly handlePointerMove = (event: FederatedPointerEvent) => {
    switch (getInteractionKind(this.interactionState)) {
      case 'slot-drag': {
        const slotDragState = this.slotDragState
        if (!slotDragState) {
          return
        }
        if (event.pointerId !== slotDragState.pointerId) {
          return
        }

        const worldPoint = this.screenToWorld(event.global.x, event.global.y)
        let nextSlotDragState: SlotDragState = {
          ...slotDragState,
          currentX: worldPoint.x,
          currentY: worldPoint.y,
        }

        if (!nextSlotDragState.moved) {
          const anchorScreen = this.worldToScreen(slotDragState.anchorX, slotDragState.anchorY)
          if (!shouldStartSlotDrag(anchorScreen.x, anchorScreen.y, event.global.x, event.global.y, DRAG_THRESHOLD)) return
          nextSlotDragState = {
            ...nextSlotDragState,
            moved: true,
          }
          this.callbacks.onDragStart?.()
          if (slotDragState.linkIndex !== null) {
            this.redrawEdge(slotDragState.linkIndex)
          }
        }

        const previousTarget = slotDragState.target
        const newTarget = this.findSlotAt(
          worldPoint.x,
          worldPoint.y,
          slotDragState.sourceNodeIndex,
        )
        nextSlotDragState = {
          ...nextSlotDragState,
          target: newTarget,
        }
        updateSlotDragInteraction(this.interactionActor, nextSlotDragState)

        for (const nodeIndex of getChangedSlotTargetNodeIndexes(previousTarget, newTarget)) {
          this.redrawNodeFrame(nodeIndex)
        }

        if (slotDragState.linkIndex !== null) {
          this.redrawEdge(slotDragState.linkIndex, true)
        }
        this.drawDragPreview()
        this.updateCanvasCursor()
        return
      }
      case 'node-drag': {
        const dragState = this.dragState
        if (!dragState) {
          return
        }
        if (event.pointerId !== dragState.pointerId) {
          return
        }

        const movedEnough = hasPointerMovedEnough(
          dragState.startScreenX,
          dragState.startScreenY,
          event.global.x,
          event.global.y,
          DRAG_THRESHOLD,
        )

        if (!dragState.moved && !movedEnough) {
          return
        }

        let nextDragState = dragState
        if (!dragState.moved) {
          if (!this.sliceState) {
            this.callbacks.onDragStart?.()
          }
          this.clearHoverFeedback()
          nextDragState = {
            ...dragState,
            moved: true,
          }
        }
        if (nextDragState === dragState) {
          nextDragState = {
            ...dragState,
            moved: true,
          }
        }
        updateNodeDragInteraction(this.interactionActor, nextDragState)
        this.updateCanvasCursor()
        const worldPoint = this.screenToWorld(event.global.x, event.global.y)
        const plan = buildNodeDragPlan({
          dragState: nextDragState,
          worldX: worldPoint.x,
          worldY: worldPoint.y,
          nodes: this.getGraphNodes(),
          links: this.store.links,
          outgoing: this.getOutgoingLinks(),
          incoming: this.getIncomingLinks(),
          resolveNodePosition: (x, y) => this.store.resolveNodePosition(x, y),
          resolveNodeGroupMove: (nodeIndexes, originPositions, deltaX, deltaY) =>
            this.resolveNodeGroupMove(nodeIndexes, originPositions, deltaX, deltaY),
        })

        for (const [nodeIndex, [resolvedX, resolvedY]] of plan.positions) {
          this.setNodePosition(nodeIndex, resolvedX, resolvedY)
          this.invalidateConnectorAssignments(nodeIndex)
          const nodeView = this.nodeViews.get(nodeIndex)
          nodeView?.container.position.set(resolvedX, resolvedY)
          this.invalidateNodeTransform(nodeIndex)
        }

        for (const linkIndex of plan.priorityEdgeIndexes) {
          this.enqueueEdgeRoute(linkIndex, true)
        }

        for (const nodeIndex of plan.affectedNodeIndexes) {
          this.redrawNodeFrame(nodeIndex)
        }

        this.refreshVisibility()
        if (!this.sliceState) {
          this.callbacks.onDragMove?.()
        }
        return
      }
      case 'marquee': {
        const marqueeState = this.marqueeState
        if (!marqueeState) {
          return
        }
        if (event.pointerId !== marqueeState.pointerId) {
          return
        }

        const movedEnough = hasPointerMovedEnough(
          marqueeState.startX,
          marqueeState.startY,
          event.global.x,
          event.global.y,
          DRAG_THRESHOLD,
        )

        if (!marqueeState.moved && !movedEnough) {
          return
        }

        updateMarqueeInteraction(this.interactionActor, {
          ...marqueeState,
          moved: true,
          currentX: event.global.x,
          currentY: event.global.y,
        })
        this.applyMarqueeSelection()
        this.drawMarquee()
        this.updateCanvasCursor()
        return
      }
      case 'pan': {
        const panState = this.panState
        if (!panState) {
          return
        }
        if (event.pointerId !== panState.pointerId) {
          return
        }

        const movedEnough = hasPointerMovedEnough(
          panState.startX,
          panState.startY,
          event.global.x,
          event.global.y,
          DRAG_THRESHOLD,
        )

        if (!panState.moved && !movedEnough) {
          return
        }

        if (!panState.moved) {
          this.clearHoverFeedback()
        }
        const nextPanState = {
          ...panState,
          moved: true,
        }
        updatePanInteraction(this.interactionActor, nextPanState)
        this.updateCanvasCursor()
        this.setView(
          panState.viewX + (event.global.x - panState.startX),
          panState.viewY + (event.global.y - panState.startY),
          this.zoom,
        )
        return
      }
      case 'idle':
        return
    }
  }

  private readonly handleWindowPointerUp = (event: PointerEvent) => {
    const slotDragState = this.slotDragState
    if (slotDragState && event.pointerId === slotDragState.pointerId) {
      if (slotDragState.moved) {
        this.completeSlotDrag()
      }
      finishSlotDragInteraction(this.interactionActor)
      this.dragPreview.clear()
      this.updateCanvasCursor()
    }
  }

  private readonly handlePointerUp = (event: FederatedPointerEvent) => {
    switch (getInteractionKind(this.interactionState)) {
      case 'node-drag': {
        const dragState = this.dragState
        if (!dragState) {
          return
        }
        if (event.pointerId !== dragState.pointerId) {
          return
        }

        this.refreshHighlights()
        if (dragState.moved && !this.sliceState) {
          this.callbacks.onGraphChange?.()
        }
        finishNodeDragInteraction(this.interactionActor)
        this.updateCanvasCursor()
        return
      }
      case 'pan': {
        const panState = this.panState
        if (!panState || event.pointerId !== panState.pointerId) {
          return
        }

        if (shouldClearSelectionOnPanPointerUp(this.interactionState, this.spacePressed)) {
          this.clearSelectionState()
        }
        finishPanInteraction(this.interactionActor)
        this.updateCanvasCursor()
        return
      }
      case 'marquee': {
        const marqueeState = this.marqueeState
        if (!marqueeState) {
          return
        }
        if (event.pointerId !== marqueeState.pointerId) {
          return
        }

        if (marqueeState.moved) {
          this.applyMarqueeSelection(true)
        } else {
          const baseSelection = [...marqueeState.baseSelection]
          this.applyNodeSelection(
            baseSelection,
            baseSelection.length ? baseSelection[baseSelection.length - 1] : null,
            false,
          )
        }
        finishMarqueeInteraction(this.interactionActor)
        this.marqueeOverlay.clear()
        this.updateCanvasCursor()
        return
      }
      case 'slot-drag':
      case 'idle':
        return
    }
  }

  private readonly handleWheel = (event: WheelEvent) => {
    event.preventDefault()
    this.stopViewAnimation()

    if (!event.ctrlKey) {
      const panFactor = 0.5
      this.setView(
        this.viewX - event.deltaX * panFactor,
        this.viewY - event.deltaY * panFactor,
        this.zoom,
      )
      return
    }

    const rect = this.app.canvas.getBoundingClientRect()
    const screenX = event.clientX - rect.left
    const screenY = event.clientY - rect.top
    const zoomDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX
    const delta = zoomDelta < 0 ? 1.1 : 0.9
    this.zoomAt(screenX, screenY, this.zoom * delta)
  }

  private readonly handleResize = () => {
    if (this.app.stage.destroyed || this.world.destroyed) {
      return
    }
    this.app.stage.hitArea = this.app.screen
    this.refreshBackground()
    this.refreshVisibility()
  }

  private readonly handleCanvasContextMenu = (event: MouseEvent) => {
    event.preventDefault()
  }

  setSpacePressed(value: boolean) {
    if (this.spacePressed === value) return
    this.spacePressed = value
    this.updateCanvasCursor()
  }

  private zoomAt(screenX: number, screenY: number, nextZoom: number) {
    const nextView = zoomViewAtPoint({
      view: this.getViewState(),
      screenX,
      screenY,
      nextZoom,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    })
    this.setView(nextView.viewX, nextView.viewY, nextView.zoom)
  }

  private animateZoomAt(screenX: number, screenY: number, nextZoom: number) {
    this.animateToView(zoomViewAtPoint({
      view: this.getViewState(),
      screenX,
      screenY,
      nextZoom,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    }))
  }

  private setView(viewX: number, viewY: number, zoom: number) {
    this.viewX = viewX
    this.viewY = viewY
    this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
    this.applyView()
  }

  private focusNode(index: number) {
    const node = this.store.nodes[index]
    if (!node) {
      return
    }

    this.animateToView(this.getFitViewForNodes([index], 1))
  }

  private focusLink(index: number) {
    const link = this.store.links[index]
    if (!link) {
      return
    }

    const [fromIndex, , toIndex] = link
    this.animateToView(this.getFitViewForNodes([fromIndex, toIndex], 1.15))
  }

  private getFitView() {
    return this.getFitViewForNodes(
      this.getVisibleNodeIndexes(),
      1,
    )
  }

  private getFitViewForNodes(nodeIndexes: number[], maxZoom = 1.1) {
    return getFitViewForNodes({
      nodeIndexes,
      nodes: this.getGraphNodes(),
      screen: this.app.screen,
      getNodeWidth: (index) => this.getNodeWidth(index),
      getNodeHeight: (index) => this.getNodeHeight(index),
      minZoom: MIN_ZOOM,
      maxZoom,
      worldPadding: WORLD_PADDING,
    })
  }

  private animateToView(target: { viewX: number, viewY: number, zoom: number }) {
    this.cancelPendingViewSync()
    this.viewAnimation = {
      startedAt: performance.now(),
      durationMs: VIEW_ANIMATION_MS,
      fromX: this.viewX,
      fromY: this.viewY,
      fromZoom: this.zoom,
      toX: target.viewX,
      toY: target.viewY,
      toZoom: clamp(target.zoom, MIN_ZOOM, MAX_ZOOM),
    }
  }

  private stopViewAnimation() {
    this.viewAnimation = null
  }

  private syncView() {
    this.syncViewTo({
      viewX: this.viewX,
      viewY: this.viewY,
      zoom: this.zoom,
    })
  }

  private syncViewTo(target: { viewX: number, viewY: number, zoom: number }) {
    this.cancelPendingViewSync()
    this.setView(target.viewX, target.viewY, target.zoom)
    this.invalidateWorldTransform()

    // Some scene rebuilds settle one frame later; reapplying the same viewport
    // avoids the transient "zoomed in" state until the user pans again.
    this.pendingViewSyncFrame = window.requestAnimationFrame(() => {
      this.pendingViewSyncFrame = null
      if (!this.canApplyView()) {
        return
      }
      this.setView(target.viewX, target.viewY, target.zoom)
      this.invalidateWorldTransform()
    })
  }

  private cancelPendingViewSync() {
    if (this.pendingViewSyncFrame === null) {
      return
    }

    window.cancelAnimationFrame(this.pendingViewSyncFrame)
    this.pendingViewSyncFrame = null
  }

  private invalidateWorldTransform() {
    if (!this.canApplyView()) {
      return
    }

    this.world._onUpdate?.()
  }

  private invalidateNodeTransform(nodeIndex: number) {
    const view = this.nodeViews.get(nodeIndex)
    if (!view || view.container.destroyed || !this.canApplyView()) {
      return
    }

    view.container._onUpdate?.()
    this.world._onUpdate?.()
  }

  private readonly processViewAnimation = () => {
    const animation = this.viewAnimation
    if (!animation) {
      return
    }

    const elapsed = performance.now() - animation.startedAt
    const progress = clamp(elapsed / animation.durationMs, 0, 1)
    const eased = easeOutCubic(progress)

    this.setView(
      lerp(animation.fromX, animation.toX, eased),
      lerp(animation.fromY, animation.toY, eased),
      lerp(animation.fromZoom, animation.toZoom, eased),
    )

    if (progress >= 1) {
      this.viewAnimation = null
    }
  }

  private applyView() {
    if (!this.canApplyView()) {
      return
    }

    this.world.position.set(this.viewX, this.viewY)
    this.world.scale.set(this.zoom)
    this.refreshBackground()
    this.refreshVisibility()

    // Zoom-level detail only affects label presentation; it must never change selection state.
    const nextDetailMode = TITLE_SCALE_LEVELS.findIndex(([threshold]) => this.zoom >= threshold)
    if (nextDetailMode !== this.detailMode) {
      this.detailMode = nextDetailMode
      const scale = TITLE_SCALE_LEVELS[nextDetailMode][1]
      TITLE_STYLE.wordWrapWidth = TITLE_WRAP_WIDTH / scale
      for (const [index, view] of this.nodeViews) {
        if (
          view.container.destroyed
          || view.title.destroyed
          || view.title.parent === null
          || !view.title.scale
          || (view.title.scale as { _observer?: unknown })._observer == null
        ) {
          continue
        }
        view.title.scale.set(scale)
        this.redrawNodeFrame(index)
      }
    }
  }

  private canApplyView() {
    return !this.app.stage.destroyed && !this.world.destroyed
  }

  private getViewState() {
    return {
      viewX: this.viewX,
      viewY: this.viewY,
      zoom: this.zoom,
    }
  }

  private updateCanvasCursor() {
    this.app.canvas.style.cursor = getCursorForInteractionState(this.interactionState, this.spacePressed)
  }

  private applyMarqueeSelection(notify = false) {
    if (!this.marqueeState) {
      return
    }

    const rect = this.getMarqueeWorldRect()
    if (!rect) {
      return
    }
    const { selection, lastSelected } = getMarqueeSelection({
      baseSelection: this.marqueeState.baseSelection,
      rect,
      nodes: this.getGraphNodes(),
      nodeIndexes: this.getVisibleNodeIndexes(),
      getNodeWidth: (index) => this.getNodeWidth(index),
      getNodeHeight: (index) => this.getNodeHeight(index),
    })

    this.applyNodeSelection(selection, lastSelected, notify)
  }

  private drawMarquee() {
    this.marqueeOverlay.clear()
    if (!this.marqueeState || !this.marqueeState.moved) {
      return
    }

    const rect = getScreenRect(
      this.marqueeState.startX,
      this.marqueeState.startY,
      this.marqueeState.currentX,
      this.marqueeState.currentY,
    )
    this.marqueeOverlay.rect(rect.x, rect.y, rect.width, rect.height).fill({
      color: 0x7bd0ff,
      alpha: 0.12,
    })
    this.marqueeOverlay.rect(rect.x, rect.y, rect.width, rect.height).stroke({
      width: 1.5,
      color: 0x7bd0ff,
      alpha: 0.9,
    })
  }

  private getMarqueeWorldRect() {
    if (!this.marqueeState) {
      return null
    }

    return getMarqueeWorldRect({
      view: this.getViewState(),
      startX: this.marqueeState.startX,
      startY: this.marqueeState.startY,
      currentX: this.marqueeState.currentX,
      currentY: this.marqueeState.currentY,
    })
  }

  private enqueueEdgeRoute(index: number, priority = false) {
    this.overlapDirty = true

    if (!this.edgeViews.has(index)) {
      return
    }

    if (this.queuedEdgeSet.has(index)) {
      if (!priority) {
        return
      }

      const existingIndex = this.queuedEdges.indexOf(index)
      if (existingIndex > 0) {
        this.queuedEdges.splice(existingIndex, 1)
        this.queuedEdges.unshift(index)
      }
      return
    }

    this.queuedEdgeSet.add(index)
    if (priority) {
      this.queuedEdges.unshift(index)
      return
    }

    this.queuedEdges.push(index)
  }

  private readonly processEdgeWork = () => {
    if (!this.queuedEdges.length) {
      return
    }

    const startedAt = performance.now()
    let processed = 0

    while (this.queuedEdges.length && processed < EDGE_ROUTE_MAX_PER_FRAME) {
      const index = this.queuedEdges.shift()
      if (index === undefined) {
        break
      }

      this.queuedEdgeSet.delete(index)
      this.redrawEdge(index, true)
      processed += 1

      if (processed > 0 && performance.now() - startedAt >= EDGE_ROUTE_BUDGET_MS) {
        break
      }
    }

    if (processed > 0) {
      this.refreshVisibility()
    }
  }

  private readonly processOverlapWork = () => {
    if (this.queuedEdges.length > 0) {
      this.overlapDirty = true
      return
    }

    const state = this.overlapState

    switch (state.phase) {
      case 'idle':
        if (!this.overlapDirty) return
        this.overlapDirty = false
        this.overlapState = createInitialOverlapState()
        this.overlapState.phase = 'build'
        break

      case 'build': {
        state.registry = buildSegmentRegistry(this.edgeViews)
        const { hGroups, vGroups } = groupByCoordinate(state.registry, 2)
        state.hGroups = hGroups
        state.vGroups = vGroups
        state.phase = 'detect'
        break
      }

      case 'detect': {
        state.collisions = detectCollisions(state.hGroups, state.vGroups)
        if (state.collisions.length === 0) {
          state.phase = 'idle'
        } else {
          state.phase = 'offset'
        }
        break
      }

      case 'offset': {
        state.offsetPlans = computeOffsetPlans(state.collisions)
        if (state.offsetPlans.length === 0) {
          state.phase = 'idle'
        } else {
          state.phase = 'writeback'
        }
        break
      }

      case 'writeback': {
        const plansByLink = new Map<number, typeof state.offsetPlans>()
        for (const plan of state.offsetPlans) {
          let list = plansByLink.get(plan.linkIndex)
          if (!list) {
            list = []
            plansByLink.set(plan.linkIndex, list)
          }
          list.push(plan)
          state.dirtyLinks.add(plan.linkIndex)
        }

        for (const [linkIndex, plans] of plansByLink) {
          const view = this.edgeViews.get(linkIndex)
          if (!view) continue
          view.segments = applyOffsetPlans(view.segments, plans)
          this.redrawEdge(linkIndex)
        }

        state.phase = 'idle'
        break
      }
    }
  }

  private readonly processDashAnimation = () => {
    const selectedNodes = this.getSelectedNodeSet()
    const selectedLink = this.store.selectedLink
    const hoveredLink = this.hoveredLink
    const connectedLinks = selectedNodes.size === 1
      ? this.getConnectedLinksForSelection(selectedNodes)
      : null

    if (selectedLink === null && hoveredLink === null && connectedLinks === null) {
      return
    }

    const deltaMS = this.app.ticker.deltaMS
    this.dashOffset = (this.dashOffset + DASH_SPEED * deltaMS) % DASH_CYCLE

    for (const [index] of this.edgeViews) {
      const isHighlighted = selectedLink !== null ? selectedLink === index : (connectedLinks?.has(index) ?? false)
      const isHovered = hoveredLink === index
      if (isHighlighted || isHovered) {
        this.redrawEdge(index)
      }
    }
  }

  private readonly processTransformGuard = () => {
    // no-op: kept for ticker registration
  }

  private readonly processAlphaAnimation = () => {
    for (const [index, target] of this.nodeAlphaTargets) {
      const view = this.nodeViews.get(index)
      if (!view) continue
      const current = view.container.alpha
      if (Math.abs(current - target) < ALPHA_EPSILON) {
        view.container.alpha = target
      } else {
        view.container.alpha = current + (target - current) * ALPHA_LERP_SPEED
      }
    }
    for (const [index, target] of this.edgeAlphaTargets) {
      const view = this.edgeViews.get(index)
      if (!view) continue
      const current = view.graphics.alpha
      if (Math.abs(current - target) < ALPHA_EPSILON) {
        view.graphics.alpha = target
      } else {
        view.graphics.alpha = current + (target - current) * ALPHA_LERP_SPEED
      }
    }
  }

  getOverlapDebugInfo() {
    return {
      registry: this.overlapState.registry,
      collisions: this.overlapState.collisions,
      offsetPlans: this.overlapState.offsetPlans,
      dirtyLinks: this.overlapState.dirtyLinks,
    }
  }

  private refreshBackground() {
    const graphics = this.background
    graphics.clear()
    graphics.rect(0, 0, this.app.screen.width, this.app.screen.height).fill({ color: 0x06090d })

    const bounds = getVisibleWorldBounds(this.getViewState(), this.app.screen)
    const step = getVisibleGridStep({
      enabled: this.store.snapEnabled,
      size: this.store.snapSize,
    }, this.zoom, BACKGROUND_MIN_SCREEN_STEP)

    const dotSize = clamp(Math.round(this.zoom * 2), 1, 3)
    const startX = Math.floor(bounds.x / step) * step
    const startY = Math.floor(bounds.y / step) * step
    const endX = bounds.x + bounds.width
    const endY = bounds.y + bounds.height

    for (let x = startX; x <= endX; x += step) {
      for (let y = startY; y <= endY; y += step) {
        const screen = this.worldToScreen(x, y)
        graphics.rect(screen.x - dotSize / 2, screen.y - dotSize / 2, dotSize, dotSize)
          .fill({ color: 0x2a3542, alpha: 0.8 })
      }
    }
  }

  private refreshVisibility() {
    const visibleWorld = getVisibleWorldBounds(this.getViewState(), this.app.screen)
    const padded = new Rectangle(
      visibleWorld.x - WORLD_PADDING,
      visibleWorld.y - WORLD_PADDING,
      visibleWorld.width + WORLD_PADDING * 2,
      visibleWorld.height + WORLD_PADDING * 2,
    )

    for (const [index, view] of this.nodeViews) {
      const [x, y] = this.getNodePosition(index)
      const visible = intersectsRect(padded, new Rectangle(x, y, this.getNodeWidth(index), this.getNodeHeight(index)))
      view.container.visible = visible
    }

    for (const [, view] of this.edgeViews) {
      view.graphics.visible = intersectsRect(padded, view.bounds)
    }

    if (this.hoveredSlot !== null) {
      const hoveredSlotView = this.nodeViews.get(this.hoveredSlot.nodeIndex)
      if (!hoveredSlotView?.container.visible) {
        this.setHoveredSlot(null)
      }
    }

    if (this.hoveredNode !== null) {
      const hoveredNodeView = this.nodeViews.get(this.hoveredNode)
      if (!hoveredNodeView?.container.visible) {
        this.setHoveredNode(null)
      }
    }

    if (this.hoveredLink !== null) {
      const hoveredEdgeView = this.edgeViews.get(this.hoveredLink)
      if (!hoveredEdgeView?.graphics.visible) {
        this.setHoveredLink(null)
      }
    }
  }

  private screenToWorld(screenX: number, screenY: number) {
    return screenToWorld(this.getViewState(), screenX, screenY)
  }

  private worldToScreen(worldX: number, worldY: number) {
    return worldToScreen(this.getViewState(), worldX, worldY)
  }

  private getNodeWidth(index: number) {
    return this.nodeViews.get(index)?.width ?? NODE_WIDTH
  }

  private getNodeHeight(index: number) {
    return this.nodeViews.get(index)?.height ?? NODE_HEIGHT
  }

  private updateNodeLayout(index: number) {
    const view = this.nodeViews.get(index)
    if (!view) {
      return
    }

    const titleY = 10
    const nextWidth = NODE_WIDTH
    const measuredHeight = Math.ceil(titleY + view.title.height + 14)
    const nextHeight = clamp(measuredHeight, NODE_HEIGHT, NODE_MAX_HEIGHT)

    view.title.position.set(12, titleY)
    view.width = nextWidth
    view.height = nextHeight
    view.container.hitArea = new Rectangle(-12, -12, nextWidth + 24, nextHeight + 24)

    view.contentMask.clear()
    view.contentMask.rect(10, 8, nextWidth - 20, nextHeight - 18).fill({ color: 0xffffff, alpha: 1 })
  }

  private resolveNodeGroupMove(
    nodeIndexes: number[],
    originPositions: Map<number, [number, number]>,
    deltaX: number,
    deltaY: number,
  ): [number, number] {
    return resolveNodeGroupMove({
      nodeIndexes,
      candidateNodeIndexes: this.getVisibleNodeIndexes(),
      originPositions,
      deltaX,
      deltaY,
      nodes: this.getGraphNodes(),
      getNodeWidth: (index) => this.getNodeWidth(index),
      getNodeHeight: (index) => this.getNodeHeight(index),
    })
  }

  private drawSlotMarkers(index: number, graphics: Graphics, active: boolean) {
    if (this.zoom < MIN_ZOOM) {
      return
    }

    const sideAssignments = this.getConnectorAssignments(index)
    const hoveredLink = this.hoveredLink

    SIDE_ORDER.forEach((side, sideIndex) => {
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, this.getNodeHeight(index))
      const markers: SlotMarkerState[] = []

      if (active) {
        for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
          const point = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(index))
          const isDragTarget = this.slotDragState?.target?.nodeIndex === index &&
            this.slotDragState.target.side === side &&
            this.slotDragState.target.slotIndex === slotIndex
          const isEmptyHovered = !isDragTarget &&
            this.hoveredSlot?.nodeIndex === index &&
            this.hoveredSlot.side === side &&
            this.hoveredSlot.slotIndex === slotIndex

          markers.push({
            side,
            slotIndex,
            x: point.x,
            y: point.y,
            size: markerSize,
            isDragTarget,
            isEmptyHovered,
            isSelectedNode: this.store.selectedNode === index,
            assignments: [],
            hoveredLink,
            hoveredSlot: this.hoveredSlot?.nodeIndex === index
              ? { side: this.hoveredSlot.side, slotIndex: this.hoveredSlot.slotIndex }
              : null,
            dragTargetColor: this.getDragTargetColor(),
            inputConnectorColor: this.store.inputConnectorColor,
            outputConnectorColor: this.store.outputConnectorColor,
          })
        }
      }

      assignments.forEach((assignment) => {
        const point = getBorderSlotPosition(side, assignment.slotIndex, slotCount, this.getNodeHeight(index))
        const existingMarker = markers.find((marker) => marker.slotIndex === assignment.slotIndex && marker.side === side)
        if (existingMarker) {
          existingMarker.assignments.push({
            role: assignment.role,
            linkIndex: assignment.linkIndex,
            slotIndex: assignment.slotIndex,
          })
        } else {
          markers.push({
            side,
            slotIndex: assignment.slotIndex,
            x: point.x,
            y: point.y,
            size: markerSize,
            isDragTarget: false,
            isEmptyHovered: false,
            isSelectedNode: this.store.selectedNode === index,
            assignments: [{
              role: assignment.role,
              linkIndex: assignment.linkIndex,
              slotIndex: assignment.slotIndex,
            }],
            hoveredLink,
            hoveredSlot: this.hoveredSlot?.nodeIndex === index
              ? { side: this.hoveredSlot.side, slotIndex: this.hoveredSlot.slotIndex }
              : null,
            dragTargetColor: this.getDragTargetColor(),
            inputConnectorColor: this.store.inputConnectorColor,
            outputConnectorColor: this.store.outputConnectorColor,
          })
        }
      })

      renderSlotMarkers(graphics, markers)
    })
  }

  private getDragTargetColor(): number {
    return getDragTargetColor(
      this.slotDragState?.relIndex ?? -1,
      (index) => this.store.getRelationColor(index),
    )
  }

  private getSlotAnchor(
    nodeIndex: number,
    otherNodeIndex: number,
    linkIndex: number,
    role: LinkRole,
  ): EdgeEndpoint {
    return getSlotAnchor({
      nodes: this.getGraphNodes(),
      nodeIndex,
      otherNodeIndex,
      linkIndex,
      role,
      nodeWidth: NODE_WIDTH,
      getNodeHeight: (index) => this.getNodeHeight(index),
      getConnectorAssignments: (index) => this.getConnectorAssignments(index),
      getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(sideIndex, assignments),
    })
  }

  private selectSlotConnection(
    nodeIndex: number,
    side: SlotSide,
    slotIndex: number,
    assignments: ConnectorAssignment[],
  ) {
    if (!assignments.length) {
      return
    }

    const cycleKey = `${nodeIndex}:${side}:${slotIndex}`
    const nextIndex = (this.slotSelectionCycle.get(cycleKey) ?? 0) % assignments.length
    const assignment = assignments[nextIndex]
    this.slotSelectionCycle.set(cycleKey, (nextIndex + 1) % assignments.length)
    this.applyLinkSelection(assignment.linkIndex)
  }

  private drawDragPreview() {
    this.dragPreview.clear()
    if (!this.slotDragState || !this.slotDragState.moved) return

    if (this.slotDragState.linkIndex !== null) {
      return
    }

    const { anchorX, anchorY, currentX, currentY, relIndex, sourceSide, target } = this.slotDragState
    const color = relIndex >= 0 ? this.store.getRelationColor(relIndex) : 0x7bd0ff
    const thickness = clamp(EDGE_THICKNESS, EDGE_MIN_SCREEN_PX / this.zoom, EDGE_MAX_SCREEN_PX / this.zoom)
    const alpha = target ? 0.8 : 0.5

    const source = { x: anchorX, y: anchorY, side: sourceSide }
    const endX = target ? target.x : currentX
    const endY = target ? target.y : currentY
    const endSide = target ? target.side : sourceSide
    const targetEndpoint = { x: endX, y: endY, side: endSide }
    const segments = buildPreviewRouteSegments(source, targetEndpoint)
    renderPreviewSegments(this.dragPreview, segments, { thickness, color, alpha })
  }

  private getActiveDraggedLinkEndpoints(linkIndex: number) {
    const dragState = this.slotDragState
    if (!dragState || !dragState.moved || dragState.linkIndex !== linkIndex) {
      return null
    }

    const link = this.store.links[linkIndex]
    if (!link) {
      return null
    }

    return getDraggedExistingLinkEndpoints({
      dragState,
      linkIndex,
      fixedSource: dragState.role === 'target'
        ? this.getSlotAnchor(link[0], dragState.sourceNodeIndex, linkIndex, 'source')
        : null,
      fixedTarget: dragState.role === 'source'
        ? this.getSlotAnchor(link[2], dragState.sourceNodeIndex, linkIndex, 'target')
        : null,
    })
  }

  private getFixedSlotEndpointAssignment(
    dragState: SlotDragState,
    link: [number, number, number] | null,
  ): SlotEndpointAssignment | null {
    return getFixedSlotEndpointAssignment({
      dragState,
      link,
      getConnectorAssignments: (index) => this.getConnectorAssignments(index),
    })
  }

  private completeSlotDrag() {
    if (!this.slotDragState) return
    let resultingLinkIndex: number | null = null

    const draggedLink = this.slotDragState.linkIndex !== null
      ? this.store.links[this.slotDragState.linkIndex] ?? null
      : null
    const fixedEndpoint = this.getFixedSlotEndpointAssignment(this.slotDragState, draggedLink)
    const resolution = resolveSlotDragResolution({
      dragState: this.slotDragState,
      link: draggedLink,
      fixedEndpoint,
    })

    if (resolution.kind === 'noop') {
      return
    }

    if (resolution.kind === 'delete-link') {
      this.store.removeLink(resolution.linkIndex)
      this.rebuildEdges()
      this.callbacks.onGraphChange?.()
      return
    }

    if (resolution.kind === 'update-link') {
      this.store.updateLink(
        resolution.linkIndex,
        resolution.from,
        resolution.rel,
        resolution.to,
        resolution.endpoints,
      )
      resultingLinkIndex = resolution.linkIndex
    } else {
      resultingLinkIndex = this.store.addLink(
        resolution.from,
        resolution.rel,
        resolution.to,
        resolution.endpoints,
      )
    }

    if (resultingLinkIndex !== null) {
      this.applyLinkSelection(resultingLinkIndex, false)
    } else {
      this.clearSelectionState(false)
    }
    this.rebuildEdges()
    this.refreshHighlights()
    if (resultingLinkIndex !== null) {
      this.callbacks.onSelectionChange?.()
    }
    this.callbacks.onGraphChange?.()
  }

  private findSlotAt(worldX: number, worldY: number, excludeNodeIndex: number): SlotDragTarget | null {
    const dragLinkIndex = this.slotDragState?.linkIndex ?? null

    for (const [index] of this.nodeViews) {
      if (dragLinkIndex === null && index === excludeNodeIndex) continue
      const node = this.store.nodes[index]
      if (!node) continue
      const [nx, ny] = this.getNodePosition(index)
      const nh = this.getNodeHeight(index)

      const sideAssignments = this.getConnectorAssignments(index)

      if (
        worldX < nx - 24 ||
        worldX > nx + NODE_WIDTH + 24 ||
        worldY < ny - 24 ||
        worldY > ny + nh + 24
      ) {
        continue
      }

      for (let sideIndex = 0; sideIndex < SIDE_ORDER.length; sideIndex += 1) {
        const side = SIDE_ORDER[sideIndex]
        const assignments = sideAssignments[side]
        const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
        const markerSize = getSlotMarkerSize(side, slotCount, nh)
        const hitSize = getSlotHitSize(markerSize)
        const grouped = groupConnectorAssignmentsBySlot(assignments)

        for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
          const slotAssignments = grouped.get(slotIndex) ?? []
          const occupied = slotAssignments.some((assignment) => assignment.linkIndex !== dragLinkIndex)
          if (occupied) {
            continue
          }

          const point = getBorderSlotPosition(side, slotIndex, slotCount, nh)
          const slotX = nx + point.x
          const slotY = ny + point.y

          if (
            Math.abs(worldX - slotX) > hitSize / 2 ||
            Math.abs(worldY - slotY) > hitSize / 2
          ) {
            continue
          }

          return {
            nodeIndex: index,
            side,
            slotIndex,
            x: slotX,
            y: slotY,
          }
        }
      }
    }

    return null
  }

  private getVisibleNodeIndexes() {
    return this.sliceState?.visibleNodeIndexes ?? this.store.nodes.map((_, index) => index)
  }

  private getVisibleLinkIndexes() {
    return this.sliceState?.visibleLinkIndexes ?? this.store.links.map((_, index) => index)
  }

  private getGraphNodes() {
    if (!this.sliceState) {
      return this.store.nodes
    }

    return this.store.nodes.map((node, index) => this.sliceState?.nodesByIndex.get(index)?.toTuple() ?? node)
  }

  private getOutgoingLinks() {
    return this.sliceState?.outgoing ?? this.store.outgoing
  }

  private getIncomingLinks() {
    return this.sliceState?.incoming ?? this.store.incoming
  }

  private getNodePosition(index: number): [number, number] {
    if (this.sliceState) {
      const sliceNode = this.sliceState.nodesByIndex.get(index)
      if (sliceNode) {
        return sliceNode.position
      }
    }

    const node = this.store.nodes[index]
    return node ? node[3] : [0, 0]
  }

  private setNodePosition(index: number, x: number, y: number) {
    const node = this.store.nodes[index]
    if (!node) {
      return
    }

    if (!this.sliceState) {
      this.store.moveNode(index, x, y)
      return
    }

    const [resolvedX, resolvedY] = this.store.resolveNodePosition(x, y)
    this.sliceState.nodesByIndex.get(index)?.setPosition(resolvedX, resolvedY)
  }

  private getRouteNodes() {
    const visibleNodeIndexes = this.getVisibleNodeIndexes()
    const graphNodes = this.getGraphNodes()
    return {
      nodes: visibleNodeIndexes.map((nodeIndex) => graphNodes[nodeIndex]),
      getNodeHeight: (index: number) => this.getNodeHeight(visibleNodeIndexes[index]),
    }
  }

  private syncSliceState(reclusterAll = false) {
    if (!this.sliceState) {
      return false
    }

    const rootNodeIndexes = this.sliceState.rootNodeIndexes
      .filter((nodeIndex) => !!this.store.nodes[nodeIndex])

    if (!rootNodeIndexes.length) {
      this.sliceState = null
      return false
    }

    const nextSlice = buildSliceGraph({
      rootNodeIndexes,
      nodes: this.store.nodes,
      links: this.store.links,
      outgoing: this.store.outgoing,
      incoming: this.store.incoming,
    })

    const previousNodes = this.sliceState.nodesByIndex
    const nextNodesByIndex = new Map<number, GraphNode>()
    for (const nodeIndex of nextSlice.visibleNodeIndexes) {
      const previous = previousNodes.get(nodeIndex)
      if (previous) {
        nextNodesByIndex.set(nodeIndex, previous.clone())
        continue
      }
      const node = this.store.nodes[nodeIndex]
      if (node) {
        nextNodesByIndex.set(nodeIndex, new GraphNode(nodeIndex, node))
      }
    }

    const previousConnectors = this.sliceState.connectorsByIndex
    const nextConnectorsByIndex = new Map<number, GraphLink>()
    for (const linkIndex of nextSlice.visibleLinkIndexes) {
      const previous = previousConnectors.get(linkIndex)
      if (previous) {
        nextConnectorsByIndex.set(linkIndex, previous.clone())
        continue
      }
      const link = this.store.links[linkIndex]
      if (link) {
        nextConnectorsByIndex.set(linkIndex, new GraphLink(linkIndex, link))
      }
    }

    if (reclusterAll) {
      const layoutPositions = buildSlicePositions({
        nodeIndexes: nextSlice.visibleNodeIndexes,
        linkIndexes: nextSlice.visibleLinkIndexes,
        nodes: this.getGraphNodes(),
        links: this.store.links,
        getNodeWidth: (index) => this.getNodeWidth(index),
        getNodeHeight: (index) => this.getNodeHeight(index),
      })

      for (const [nodeIndex, position] of layoutPositions) {
        const [resolvedX, resolvedY] = this.store.resolveNodePosition(position[0], position[1])
        nextNodesByIndex.get(nodeIndex)?.setPosition(resolvedX, resolvedY)
      }
    }

    this.sliceState = {
      ...nextSlice,
      rootNodeIndexes,
      nodesByIndex: nextNodesByIndex,
      connectorsByIndex: nextConnectorsByIndex,
      previousView: this.sliceState.previousView,
    }

    return true
  }

  private resetInteractionState() {
    resetInteraction(this.interactionActor)
    this.dragPreview.clear()
    this.marqueeOverlay.clear()
    this.updateCanvasCursor()
  }

  private emitSliceChange() {
    this.callbacks.onSliceChange?.({
      active: this.sliceActive,
      rootCount: this.sliceRootCount,
      visibleCount: this.sliceVisibleNodeCount,
    })
  }

  getSelectedNodeSet() {
    const selection = getEffectiveSelectedNodeSet(this.selectedNodes, this.store.selectedNode)
    if (!this.sliceState) {
      return selection
    }

    return new Set([...selection].filter((nodeIndex) => this.sliceState?.visibleNodeSet.has(nodeIndex)))
  }

  getViewportCenter() {
    return this.screenToWorld(
      this.app.screen.width / 2,
      this.app.screen.height / 2,
    )
  }

  getInteractionKind() {
    return getInteractionKind(this.interactionState)
  }

  allowsShortcut(shortcutId: string) {
    return isShortcutAllowedForInteraction(this.interactionState, shortcutId)
  }

  private applyNodeSelection(
    nodeIndexes: Iterable<number>,
    selectedNodeIndex: number | null,
    notify = true,
  ) {
    this.selectedNodes.clear()
    for (const nodeIndex of nodeIndexes) {
      this.selectedNodes.add(nodeIndex)
    }
    this.store.setLinkSelection(null)
    this.store.setNodeSelection(selectedNodeIndex)
    this.refreshHighlights()
    if (notify) {
      this.callbacks.onSelectionChange?.()
    }
  }

  private applyLinkSelection(linkIndex: number | null, notify = true) {
    this.selectedNodes.clear()
    this.store.setLinkSelection(linkIndex)
    this.refreshHighlights()
    if (notify) {
      this.callbacks.onSelectionChange?.()
    }
  }

  private clearSelectionState(notify = true) {
    this.selectedNodes.clear()
    this.store.clearSelection()
    this.refreshHighlights()
    if (notify) {
      this.callbacks.onSelectionChange?.()
    }
  }

  setSingleNodeSelection(index: number | null) {
    this.applyNodeSelection(index === null ? [] : [index], index, false)
  }

  private clearHoverFeedback() {
    const previousHoveredSlotNode = this.hoveredSlot?.nodeIndex ?? null
    const previousHoveredNode = this.hoveredNode
    const previousHoveredLink = this.hoveredLink

    this.hoveredSlot = null
    this.hoveredNode = null
    this.hoveredLink = null

    if (previousHoveredSlotNode !== null) {
      const slotView = this.nodeViews.get(previousHoveredSlotNode)
      if (slotView) {
        slotView.container.cursor = 'grab'
      }
      this.redrawNodeFrame(previousHoveredSlotNode)
    }

    if (previousHoveredNode !== null && previousHoveredNode !== previousHoveredSlotNode) {
      this.redrawNodeFrame(previousHoveredNode)
    }

    if (previousHoveredLink !== null) {
      for (const nodeIndex of getAffectedNodeIndexesForHoveredLinkChange(previousHoveredLink, null, this.store.links)) {
        this.redrawNodeFrame(nodeIndex)
      }
      for (const linkIndex of this.edgeViews.keys()) {
        this.redrawEdge(linkIndex)
      }
    }
  }

  getNodeLayoutSize(index: number) {
    return {
      width: this.getNodeWidth(index),
      height: this.getNodeHeight(index),
    }
  }

  private getConnectedNodesForSelection(selectedNodes: Set<number>) {
    const outgoing = this.getOutgoingLinks()
    const incoming = this.getIncomingLinks()
    return getConnectedNodesForSelection(
      selectedNodes,
      (nodeIndex) => {
        const connected = new Set<number>()
        if (nodeIndex === null) {
          return connected
        }
        connected.add(nodeIndex)
        for (const linkIndex of outgoing[nodeIndex] ?? []) {
          connected.add(this.store.links[linkIndex][2])
        }
        for (const linkIndex of incoming[nodeIndex] ?? []) {
          connected.add(this.store.links[linkIndex][0])
        }
        return connected
      },
    )
  }

  private getConnectedLinksForSelection(selectedNodes: Set<number>) {
    const outgoing = this.getOutgoingLinks()
    const incoming = this.getIncomingLinks()
    return getConnectedLinksForSelection(
      selectedNodes,
      (nodeIndex) => {
        const connected = new Set<number>()
        if (nodeIndex === null) {
          return connected
        }
        for (const linkIndex of outgoing[nodeIndex] ?? []) {
          connected.add(linkIndex)
        }
        for (const linkIndex of incoming[nodeIndex] ?? []) {
          connected.add(linkIndex)
        }
        return connected
      },
    )
  }

  private setHoveredNode(index: number | null) {
    if (index !== null && !canHoverInteractionTarget(this.interactionState, 'node')) {
      return
    }
    if (this.hoveredNode === index) {
      return
    }

    const previous = this.hoveredNode
    this.hoveredNode = index
    if (previous !== null) {
      this.redrawNodeFrame(previous)
    }
    if (index !== null) {
      this.redrawNodeFrame(index)
    }
  }

  setHoveredLink(index: number | null) {
    if (index !== null && !canHoverInteractionTarget(this.interactionState, 'link')) {
      return
    }
    if (this.hoveredLink === index) {
      return
    }

    const previousLink = this.hoveredLink
    this.hoveredLink = index
    for (const nodeIndex of getAffectedNodeIndexesForHoveredLinkChange(previousLink, index, this.store.links)) {
      this.redrawNodeFrame(nodeIndex)
    }
    for (const linkIndex of this.edgeViews.keys()) {
      this.redrawEdge(linkIndex)
    }
  }

  private setHoveredSlot(slot: HoveredSlotState | null) {
    if (slot !== null && !canHoverInteractionTarget(this.interactionState, 'slot')) {
      return
    }
    if (isSameHoveredSlot(this.hoveredSlot, slot)) {
      return
    }

    const previousNodeIndex = this.hoveredSlot?.nodeIndex ?? null
    this.hoveredSlot = slot

    // Update container cursor so slot cursor isn't overridden by the parent's 'grab'
    if (previousNodeIndex !== null) {
      const prevView = this.nodeViews.get(previousNodeIndex)
      if (prevView) prevView.container.cursor = 'grab'
      this.redrawNodeFrame(previousNodeIndex)
    }
    if (slot) {
      const slotView = this.nodeViews.get(slot.nodeIndex)
      if (slotView) slotView.container.cursor = 'crosshair'
      if (slot.nodeIndex !== previousNodeIndex) {
        this.redrawNodeFrame(slot.nodeIndex)
      } else {
        this.redrawNodeFrame(slot.nodeIndex)
      }
    }
  }

  private getConnectorAssignments(nodeIndex: number): Record<SlotSide, ConnectorAssignment[]> {
    const cached = this.connectorAssignments.get(nodeIndex)
    if (cached) {
      return cached
    }
    const resolved = buildConnectorAssignments({
      nodeIndex,
      nodes: this.getGraphNodes(),
      links: this.store.links,
      outgoing: this.getOutgoingLinks(),
      incoming: this.getIncomingLinks(),
      slotConfig: this.store.slotConfig,
      nodeWidth: NODE_WIDTH,
      getNodeHeight: (index) => this.getNodeHeight(index),
    })
    this.connectorAssignments.set(nodeIndex, resolved)
    return resolved
  }

  private getRenderedSlotCount(sideIndex: number, assignments: ConnectorAssignment[]) {
    return resolveRenderedSlotCount(this.store.slotConfig[sideIndex], assignments)
  }

  private invalidateConnectorAssignments(nodeIndex: number) {
    this.connectorAssignments.delete(nodeIndex)

    for (const linkIndex of this.getOutgoingLinks()[nodeIndex] ?? []) {
      const [, , otherNodeIndex] = this.store.links[linkIndex]
      this.connectorAssignments.delete(otherNodeIndex)
    }
    for (const linkIndex of this.getIncomingLinks()[nodeIndex] ?? []) {
      const [otherNodeIndex] = this.store.links[linkIndex]
      this.connectorAssignments.delete(otherNodeIndex)
    }
  }

}

function lerp(from: number, to: number, progress: number) {
  return from + (to - from) * progress
}

function easeOutCubic(value: number) {
  const inverse = 1 - value
  return 1 - inverse * inverse * inverse
}
