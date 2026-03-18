import {
  Application,
  Container,
  FederatedPointerEvent,
  Graphics,
  Rectangle,
  TextStyle,
} from 'pixi.js'
import { GraphStore, NODE_HEIGHT, NODE_MAX_HEIGHT, NODE_WIDTH, type GraphNodeTuple } from './model'
import {
  buildConnectorAssignments,
  getRenderedSlotCount as resolveRenderedSlotCount,
  type ConnectorAssignment,
  type SlotSide,
} from './linkSlots'
import {
  buildPreviewRouteSegments,
} from './edgeRouting'
import {
  getDraggedExistingLinkEndpoints,
  resolveSlotDragResolution,
  shouldStartSlotDrag,
  type SlotDragState,
} from './slotDrag'
import {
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
} from './state/overlap'
import {
  resolveNodeGroupMove,
} from './nodePlacement'
import {
  getConnectedLinksForSelection,
  getConnectedNodesForSelection,
  getMarqueeSelection,
} from './selection'
import {
  areHighlightTargetsEqual,
  computeHighlightTargets,
  type HoveredSlotState,
} from './state/highlightState'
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
  EDGE_DASH_CYCLE,
  computeEdgeRenderStyle,
  getEdgeThicknessForZoom,
  computeNodeFrameStyle,
  renderPreviewSegments,
} from './graphRendering'
import {
  createMarqueeState,
  createNodeDragState,
  createPanState,
  hasPointerMovedEnough,
  resolveNodeSelectionForDrag,
  type MarqueeState,
  type NodeDragState,
  type PanState,
} from './state/interactionState'
import {
  beginNodePointerInteraction,
  beginStagePointerInteraction,
  clearHoveredSlotForNode,
  clearHoverState,
  clearSelection as clearInteractionSelection,
  createEditorInteractionActor,
  finishMarqueeInteraction,
  finishNodeDragInteraction,
  finishPanInteraction,
  finishSlotDragInteraction,
  getInteractionKind,
  getMarqueeState,
  getNodeDragState,
  getPanState,
  getHoveredLink as getInteractionHoveredLink,
  getHoveredNode as getInteractionHoveredNode,
  getHoveredSlot as getInteractionHoveredSlot,
  getSelectedLink as getInteractionSelectedLink,
  getSlotDragState,
  getResolvedSelectedNodeSet,
  isShortcutAllowedForInteraction,
  matchInteraction,
  resetInteraction,
  resolveInteractionUiState,
  setLinkSelection as setInteractionLinkSelection,
  setNodeSelection as setInteractionNodeSelection,
  shouldClearSelectionOnPanPointerUp,
  shouldClearSelectionOnStagePointerDown,
  updateMarqueeInteraction,
  updateNodeDragInteraction,
  updateHoveredLink,
  updateHoveredNode,
  updateHoveredSlot,
  updatePanInteraction,
  updateSlotDragInteraction,
  setSpacePressed as setInteractionSpacePressed,
  type EditorInteractionActor,
  type EditorInteractionState,
} from './state/editorInteractionMachine'
import { areNodeRenderStatesEqual, buildEditorGraphViewState } from './state/editorViewState'
import { GraphEditorConnection } from './entities/editorConnection'
import { GraphEditorNode } from './entities/editorNode'
import { buildNodeDragPlan } from './nodeDragFlow'
import {
  getChangedSlotTargetNodeIndexes,
  getDragTargetColor,
} from './slotInteraction'
import {
  buildSliceDocument,
  mergeSliceDocumentIntoStore,
  type SliceDocumentData,
} from './slice'
import { buildSliceDocumentInWorker, mergeSliceDocumentInWorker } from './workers/sliceWorkerClient'
import { runGraphLayoutAlgorithm, type GraphLayoutAlgorithmId } from './layout'
import { clamp } from './utils'

const WORLD_PADDING = 160
const BACKGROUND_MIN_SCREEN_STEP = 18
const MIN_ZOOM = 0.2
const MAX_ZOOM = 2.5
const DRAG_THRESHOLD = 5
const EDGE_ROUTE_BUDGET_MS = 4
const EDGE_ROUTE_MAX_PER_FRAME = 8
const VIEW_ANIMATION_MS = 220
const DASH_SPEED = 0.06
const ALPHA_LERP_SPEED = 0.18
const ALPHA_EPSILON = 0.005
const DIM_NODE_ALPHA = 0.35
const EDGE_HIT_TOLERANCE = 10
const DRAG_REROUTE_PADDING = 24
const BULK_SELECTION_EDGE_CONTEXT_THRESHOLD = 120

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
  onSelectionChange?: (selection: EditorSelectionState) => void
  onGraphChange?: () => void
  onStoreChange?: () => void
  onDragStart?: () => void
  onDragMove?: () => void
  onNodeContextMenu?: (payload: { nodeIndex: number, clientX: number, clientY: number }) => void
  onSliceChange?: (payload: { active: boolean, rootCount: number, visibleCount: number }) => void
}

export interface EditorSelectionState {
  selectedNodeIndexes: Set<number>
  selectedNodeIndex: number | null
  selectedLinkIndex: number | null
  selectedNodeCount: number
}

interface SliceState {
  parentStore: GraphStore
  rootLocalNodeIndexes: number[]
  localToGlobalNodeIndexes: number[]
  originalVisibleGlobalNodeIndexes: number[]
  originalVisibleGlobalLinkIndexes: number[]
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
  private readonly nodeViews = new Map<number, GraphEditorNode>()
  private readonly edgeViews = new Map<number, GraphEditorConnection>()
  private readonly connectorAssignments = new Map<number, Record<SlotSide, ConnectorAssignment[]>>()
  private readonly queuedEdges: number[] = []
  private readonly queuedEdgeSet = new Set<number>()
  private sliceState: SliceState | null = null
  private readonly interactionActor: EditorInteractionActor = createEditorInteractionActor()
  private interactionState: EditorInteractionState = this.interactionActor.getSnapshot()
  private readonly interactionSubscription: { unsubscribe(): void }
  private readonly dragPreview = new Graphics()
  private viewAnimation: ViewAnimation | null = null
  private pendingViewSyncFrame: number | null = null
  private viewX = 0
  private viewY = 0
  private zoom = 1
  private detailMode = 0
  private overlapState: OverlapState = createInitialOverlapState()
  private overlapDirty = false
  private dashOffset = 0
  private readonly nodeAlphaTargets = new Map<number, number>()
  private edgeSelectionContextNeutral = true

  constructor(app: Application, store: GraphStore, callbacks: EditorCallbacks = {}) {
    this.app = app
    this.store = store
    this.callbacks = callbacks
    this.interactionSubscription = this.interactionActor.subscribe((snapshot) => {
      const previous = this.interactionState
      this.interactionState = snapshot
      this.handleInteractionStateChange(previous, snapshot)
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

  private get hoveredNode() {
    return getInteractionHoveredNode(this.interactionState)
  }

  private get hoveredLink() {
    return getInteractionHoveredLink(this.interactionState)
  }

  private get hoveredSlot() {
    return getInteractionHoveredSlot(this.interactionState)
  }

  setStore(store: GraphStore) {
    this.store = store
    this.sliceState = null
    this.cancelPendingViewSync()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncViewTo(this.getFitView())
    this.refreshHighlights()
    this.emitSliceChange()
    this.callbacks.onStoreChange?.()
  }

  rebuild() {
    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncView()
    this.refreshHighlights()
    this.refreshVisibility()
    this.emitSliceChange()
  }

  get selectedNodeCount() {
    return this.getSelectedNodeSet().size
  }

  getSelectionState(): EditorSelectionState {
    const selectedNodeIndexes = this.getSelectedNodeSet()
    return {
      selectedNodeIndexes,
      selectedNodeIndex: selectedNodeIndexes.size === 1
        ? [...selectedNodeIndexes][0] ?? null
        : null,
      selectedLinkIndex: getInteractionSelectedLink(this.interactionState),
      selectedNodeCount: selectedNodeIndexes.size,
    }
  }

  getStore() {
    return this.store
  }

  get sliceActive() {
    return this.sliceState !== null
  }

  get sliceVisibleNodeCount() {
    return this.sliceState ? this.store.nodes.length : 0
  }

  get sliceRootCount() {
    return this.sliceState?.rootLocalNodeIndexes.length ?? 0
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

  selectNode(index: number | null) {
    this.applyNodeSelection(index === null ? [] : [index], index)
  }

  selectLink(index: number | null) {
    this.applyLinkSelection(index)
  }

  openSlice(nodeIndexes: number[]) {
    const rootNodeIndexes = this.resolveSliceRootNodeIndexes(nodeIndexes)
    if (!rootNodeIndexes.length) {
      return
    }

    const sliceDocument = buildSliceDocument({
      rootNodeIndexes,
      store: this.store,
      getNodeWidth: (index) => this.getNodeWidth(index),
      getNodeHeight: (index) => this.getNodeHeight(index),
    })
    this.applySliceDocument(this.store, sliceDocument)
  }

  async openSliceInWorker(nodeIndexes: number[]) {
    const rootNodeIndexes = this.resolveSliceRootNodeIndexes(nodeIndexes)
    if (!rootNodeIndexes.length) {
      return false
    }

    const parentStore = this.store
    const sliceDocument = await buildSliceDocumentInWorker({
      data: parentStore.cloneData(),
      rootNodeIndexes,
      nodeWidths: parentStore.nodes.map((_, index) => this.getNodeWidth(index)),
      nodeHeights: parentStore.nodes.map((_, index) => this.getNodeHeight(index)),
    })

    this.applySliceDocument(parentStore, sliceDocument)
    return true
  }

  closeSlice() {
    const previousView = this.sliceState?.previousView ?? this.getViewState()
    if (!this.sliceState) {
      return false
    }
    const changed = mergeSliceDocumentIntoStore({
      parentStore: this.sliceState.parentStore,
      sliceStore: this.store,
      localToGlobalNodeIndexes: this.sliceState.localToGlobalNodeIndexes,
      originalVisibleGlobalNodeIndexes: this.sliceState.originalVisibleGlobalNodeIndexes,
      originalVisibleGlobalLinkIndexes: this.sliceState.originalVisibleGlobalLinkIndexes,
    })

    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.resetInteractionState()
    this.store = this.sliceState.parentStore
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

  async closeSliceInWorker() {
    if (!this.sliceState) {
      return false
    }

    const previousView = this.sliceState.previousView ?? this.getViewState()
    const {
      parentStore,
      localToGlobalNodeIndexes,
      originalVisibleGlobalNodeIndexes,
      originalVisibleGlobalLinkIndexes,
    } = this.sliceState
    const { data, changed } = await mergeSliceDocumentInWorker({
      parentData: parentStore.cloneData(),
      sliceData: this.store.cloneData(),
      localToGlobalNodeIndexes,
      originalVisibleGlobalNodeIndexes,
      originalVisibleGlobalLinkIndexes,
    })

    if (changed) {
      parentStore.restoreData(data)
    }

    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.resetInteractionState()
    this.store = parentStore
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
          ? [...nodeIndexes].filter((nodeIndex) => nodeIndex >= 0 && nodeIndex < this.store.nodes.length)
          : this.store.nodes.map((_, index) => index),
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
      links: this.store.links.flatMap(([fromIndex, , toIndex]) => {
        const from = localIndexByGlobal.get(fromIndex)
        const to = localIndexByGlobal.get(toIndex)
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
      this.store.moveNode(nodeIndex, resolvedX, resolvedY)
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
    return this.store.nodes[index] ?? null
  }

  updateSliceNodeDraft(index: number, patch: { id?: string, title?: string, description?: string }) {
    if (!this.sliceState) {
      return false
    }
    this.store.updateNode(index, patch)
    this.refreshNode(index)
    return true
  }

  updateSliceRelation(linkIndex: number, value: string) {
    if (!this.sliceState) {
      return false
    }

    const relIndex = this.store.ensureRelationType(value)
    this.store.links[linkIndex][1] = relIndex
    this.rebuildEdges()
    return true
  }

  removeSliceLink(linkIndex: number) {
    if (!this.sliceState) {
      return false
    }

    const sourceNode = this.store.links[linkIndex]?.[0] ?? null
    this.store.removeLink(linkIndex)
    this.rebuildEdges()
    if (sourceNode !== null && this.store.nodes[sourceNode]) {
      this.selectNode(sourceNode)
    } else {
      this.clearSelection()
    }
    return true
  }

  removeSliceNode(nodeIndex: number) {
    if (!this.sliceState || nodeIndex < 0 || nodeIndex >= this.store.nodes.length) {
      return false
    }

    const remainingNodeIndexes = this.sliceState.localToGlobalNodeIndexes.filter((_, index) => index !== nodeIndex)
    this.sliceState.localToGlobalNodeIndexes = remainingNodeIndexes
    this.sliceState.rootLocalNodeIndexes = this.sliceState.rootLocalNodeIndexes
      .filter((index) => index !== nodeIndex)
      .map((index) => index > nodeIndex ? index - 1 : index)
    this.store.removeNode(nodeIndex)
    this.rebuild()
    this.clearSelection()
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
    view.setPosition(x, y)
    this.invalidateNodeTransform(index)
    view.setTitle(title)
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
    for (const view of this.edgeViews.values()) {
      view.destroy()
    }
    this.edgeViews.clear()
    this.connectorAssignments.clear()
    this.queuedEdges.length = 0
    this.queuedEdgeSet.clear()
    this.overlapState = createInitialOverlapState()
    this.overlapDirty = false
    updateHoveredLink(this.interactionActor, this.interactionState, null)
    this.edgeLayer.removeChildren()
    this.buildEdges()
    this.refreshHighlights()
    this.refreshVisibility()
  }

  refreshHighlights() {
    const selectedNodes = this.getSelectedNodeSet()
    const selectedLink = getInteractionSelectedLink(this.interactionState)
    const hoveredLink = this.hoveredLink
    const disableSelectionEdgeContext = this.shouldDisableSelectionEdgeContext(
      selectedNodes,
      selectedLink,
      hoveredLink,
    )
    const targets = computeHighlightTargets({
      selectedNodes,
      selectedLink,
      hoveredLink,
      hoveredNode: this.hoveredNode,
      disableSelectionEdgeContext,
      links: this.store.links,
      nodeIndexes: this.nodeViews.keys(),
      dimNodeAlpha: DIM_NODE_ALPHA,
      getConnectedNodesForSelection: (nodes) => this.getConnectedNodesForSelection(nodes),
      getConnectedLinksForSelection: (nodes) => this.getConnectedLinksForSelection(nodes),
    })

    for (const index of this.nodeViews.keys()) {
      this.redrawNodeFrame(index)
      this.nodeAlphaTargets.set(index, targets.nodeAlphaTargets.get(index) ?? 1)
    }

    const shouldRedrawEdges = !disableSelectionEdgeContext || !this.edgeSelectionContextNeutral
    if (shouldRedrawEdges) {
      for (const index of this.edgeViews.keys()) {
        this.redrawEdge(index)
      }
    }
    this.edgeSelectionContextNeutral = disableSelectionEdgeContext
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
      view.destroy()
    }
    for (const view of this.edgeViews.values()) {
      view.destroy()
    }
    this.nodeViews.clear()
    this.edgeViews.clear()
    this.nodeAlphaTargets.clear()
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
      const node = new GraphEditorNode({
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
            selectedNodes: this.getSelectedNodeSet(),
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
              this.applyLinkSelection(slotDrag.linkIndex, false)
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
          } else {
            clearHoveredSlotForNode(this.interactionActor, this.interactionState, index)
          }
        },
        onPointerLeave: () => {
          clearHoveredSlotForNode(this.interactionActor, this.interactionState, index)
          this.setHoveredNode(null)
        },
        onDoubleTap: (event) => {
          event.stopPropagation()
          this.focusNode(index)
        },
      })

      this.nodeViews.set(index, node)
      node.attachTo(this.nodeLayer)
      this.updateNodeLayout(index)
      this.redrawNodeFrame(index)
    }
  }

  private buildEdges() {
    for (const index of this.getVisibleLinkIndexes()) {
      const connection = new GraphEditorConnection({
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

      this.edgeViews.set(index, connection)
      connection.attachTo(this.edgeLayer)
      if (this.shouldProcessEdge(index)) {
        this.enqueueEdgeRoute(index)
      } else {
        connection.setVisible(false)
      }
    }
  }

  private redrawNodeFrame(index: number) {
    const node = this.nodeViews.get(index)
    if (!node) {
      return
    }
    const viewState = this.getEditorGraphViewState()
    const frameStyle = computeNodeFrameStyle(viewState.getNodeFlags(index))
    const interactionUi = resolveInteractionUiState(this.interactionState)
    const nodeSlotsActive = viewState.isNodeSlotActive(index)
    const sideAssignments = this.getConnectorAssignments(index)
    node.render({
      frameStyle,
      slotsVisible: nodeSlotsActive && interactionUi.slotVisualsVisible,
      slotHitAreasActive: nodeSlotsActive && interactionUi.slotHitAreasActive,
      zoom: this.zoom,
      minZoom: MIN_ZOOM,
      sideAssignments,
      slotFlags: viewState.getSlotFlags(index),
      dragTargetColor: this.getDragTargetColor(),
      inputConnectorColor: this.store.inputConnectorColor,
      outputConnectorColor: this.store.outputConnectorColor,
      getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(index, sideIndex, assignments),
      onSlotPointerDown: (side, slotIndex, slotAssignments, event) => {
        const slotDrag = this.createSlotDragState(index, side, slotIndex, slotAssignments, event)
        if (beginNodePointerInteraction(this.interactionActor, {
          drag: this.createNodeDragState(index, event),
          slotDrag,
        }) === 'slot-drag') {
          if (slotDrag.linkIndex !== null) {
            this.applyLinkSelection(slotDrag.linkIndex, false)
          }
          this.updateCanvasCursor()
        }
      },
      onSlotPointerOver: (side, slotIndex) => {
        this.setHoveredSlot({ nodeIndex: index, side, slotIndex })
      },
      onSlotPointerOut: () => {
        this.setHoveredSlot(null)
      },
      onSlotPointerTap: (side, slotIndex, slotAssignments) => {
        if (!this.slotDragState?.moved) {
          this.selectSlotConnection(index, side, slotIndex, slotAssignments)
        }
      },
    })
  }

  private redrawEdge(index: number, recomputeRoute = false) {
    const link = this.store.links[index]
    const connection = this.edgeViews.get(index)
    if (!link || !connection) {
      return
    }

    if (!this.shouldProcessEdge(index)) {
      connection.setVisible(false)
      return
    }

    const [fromIndex, relIndex, toIndex] = link
    const fromNode = this.store.nodes[fromIndex]
    const toNode = this.store.nodes[toIndex]
    const sourceNodeView = this.nodeViews.get(fromIndex)
    const targetNodeView = this.nodeViews.get(toIndex)
    if (!fromNode || !toNode || !sourceNodeView || !targetNodeView) {
      return
    }

    const dragEndpoints = this.getActiveDraggedLinkEndpoints(index)
    const [fromX, fromY] = this.getNodePosition(fromIndex)
    const [toX, toY] = this.getNodePosition(toIndex)
    const sourceSlot = dragEndpoints?.source ?? sourceNodeView.resolveLinkEndpoint({
      nodes: this.getGraphNodes(),
      otherNodeIndex: toIndex,
      linkIndex: index,
      role: 'source',
      nodeX: fromX,
      nodeY: fromY,
      sideAssignments: this.getConnectorAssignments(fromIndex),
      getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(fromIndex, sideIndex, assignments),
      getNodeHeight: (nodeIndex) => this.getNodeHeight(nodeIndex),
    })
    const targetSlot = dragEndpoints?.target ?? targetNodeView.resolveLinkEndpoint({
      nodes: this.getGraphNodes(),
      otherNodeIndex: fromIndex,
      linkIndex: index,
      role: 'target',
      nodeX: toX,
      nodeY: toY,
      sideAssignments: this.getConnectorAssignments(toIndex),
      getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(toIndex, sideIndex, assignments),
      getNodeHeight: (nodeIndex) => this.getNodeHeight(nodeIndex),
    })

    if (recomputeRoute || dragEndpoints !== null || !connection.hasSegments()) {
      const routeNodes = this.getRouteNodes()
      connection.resolveRoute({
        source: sourceSlot,
        target: targetSlot,
        nodes: routeNodes.nodes,
        linkCount: this.store.links.length,
        getNodeHeight: (nodeIndex) => routeNodes.getNodeHeight(nodeIndex),
      })
    }

    const viewState = this.getEditorGraphViewState()
    const relationColor = this.store.getRelationColor(relIndex)
    const { isHighlighted, isHovered, isDimmed, dashed } = viewState.getEdgeFlags(index)
    const edgeStyle = computeEdgeRenderStyle({
      zoom: this.zoom,
      relationColor,
      isHighlighted,
      isHovered,
      isDimmed,
      dashed,
    })
    connection.render({
      segments: connection.getSegments(),
      style: edgeStyle,
      dashOffset: this.dashOffset,
      hitTolerance: EDGE_HIT_TOLERANCE,
    })
  }

  private installInteraction() {
    this.app.stage.on('pointerdown', this.handleStagePointerDown)
    this.app.stage.on('pointertap', this.handleStagePointerTap)
    this.app.stage.on('pointerup', this.handlePointerUp)
    this.app.stage.on('pointerupoutside', this.handlePointerUp)
    this.app.stage.on('globalpointermove', this.handlePointerMove)
    window.addEventListener('pointerup', this.handleWindowPointerUp)
  }

  private createNodeDragState(index: number, event: FederatedPointerEvent, nodeIndexes = [...this.getSelectedNodeSet()]) {
    const worldPoint = this.screenToWorld(event.global.x, event.global.y)

    return createNodeDragState({
      nodeIndex: index,
      nodeIndexes,
      pointerId: event.pointerId,
      startScreenX: event.global.x,
      startScreenY: event.global.y,
      startWorldX: worldPoint.x,
      startWorldY: worldPoint.y,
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
    const nodeView = this.nodeViews.get(nodeIndex)
    if (!nodeView) {
      throw new Error(`Missing editor node ${nodeIndex}.`)
    }

    const [nx, ny] = this.getNodePosition(nodeIndex)
    const allAssignments = this.getConnectorAssignments(nodeIndex)
    return nodeView.beginSlotDrag({
      side,
      slotIndex,
      slotAssignments,
      pointerId: event.pointerId,
      selectedLinkIndex: getInteractionSelectedLink(this.interactionState),
      nodeX: nx,
      nodeY: ny,
      sideAssignments: allAssignments,
      getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(nodeIndex, sideIndex, assignments),
      fallbackRelationIndex: this.store.relationTypes[0] ? 0 : -1,
      getRelationIndex: (linkIndex) => this.store.links[linkIndex]?.[1] ?? -1,
    })
  }

  private getSlotPointerTarget(nodeIndex: number, localX: number, localY: number): SlotPointerTarget | null {
    const view = this.nodeViews.get(nodeIndex)
    if (!view) {
      return null
    }
    return view.getSlotPointerTarget(
      localX,
      localY,
      this.getConnectorAssignments(nodeIndex),
      (sideIndex, assignments) => this.getRenderedSlotCount(nodeIndex, sideIndex, assignments),
    )
  }

  private readonly handleStagePointerDown = (event: FederatedPointerEvent) => {
    if (event.target !== this.app.stage) {
      return
    }

    this.stopViewAnimation()
    const action = beginStagePointerInteraction(this.interactionActor, {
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
        event.shiftKey ? this.getSelectedNodeSet() : new Set<number>(),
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
    return matchInteraction(this.interactionState, {
      idle: () => undefined,
      'slot-drag': (slotDragState) => {
        if (event.pointerId !== slotDragState.pointerId) {
          return
        }

        const worldPoint = this.screenToWorld(event.global.x, event.global.y)
        const previousHoveredNodeIndex = this.getNodeIndexAtExpandedBoundsPoint(
          slotDragState.currentX,
          slotDragState.currentY,
          slotDragState.sourceNodeIndex,
        )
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
        const nextHoveredNodeIndex = this.getNodeIndexAtExpandedBoundsPoint(
          nextSlotDragState.currentX,
          nextSlotDragState.currentY,
          nextSlotDragState.sourceNodeIndex,
        )

        for (const nodeIndex of getChangedSlotTargetNodeIndexes(previousTarget, newTarget)) {
          this.redrawNodeFrame(nodeIndex)
        }
        if (previousHoveredNodeIndex !== nextHoveredNodeIndex) {
          if (previousHoveredNodeIndex !== null) {
            this.redrawNodeFrame(previousHoveredNodeIndex)
          }
          if (nextHoveredNodeIndex !== null) {
            this.redrawNodeFrame(nextHoveredNodeIndex)
          }
        }

        if (slotDragState.linkIndex !== null) {
          this.redrawEdge(slotDragState.linkIndex, true)
        }
        this.drawDragPreview()
        this.updateCanvasCursor()
        return
      },
      'node-drag': (dragState) => {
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
          snapCoordinate: (value) => this.store.resolveNodeCoordinate(value),
          resolveNodeGroupMove: (nodeIndexes, originPositions, deltaX, deltaY) =>
            this.resolveNodeGroupMove(nodeIndexes, originPositions, deltaX, deltaY),
        })

        for (const [nodeIndex, [resolvedX, resolvedY]] of plan.positions) {
          this.setNodePosition(nodeIndex, resolvedX, resolvedY)
          this.invalidateConnectorAssignments(nodeIndex)
          const nodeView = this.nodeViews.get(nodeIndex)
          nodeView?.setPosition(resolvedX, resolvedY)
          this.invalidateNodeTransform(nodeIndex)
        }

        for (const linkIndex of plan.priorityEdgeIndexes) {
          this.enqueueEdgeRoute(linkIndex, true)
        }
        this.enqueueObstacleAffectedRoutes(nextDragState, plan.positions)

        for (const nodeIndex of plan.affectedNodeIndexes) {
          this.redrawNodeFrame(nodeIndex)
        }

        this.refreshVisibility()
        if (!this.sliceState) {
          this.callbacks.onDragMove?.()
        }
        return
      },
      marquee: (marqueeState) => {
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
      },
      pan: (panState) => {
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
      },
    })
  }

  private readonly handleWindowPointerUp = (event: PointerEvent) => {
    matchInteraction(this.interactionState, {
      idle: () => undefined,
      'node-drag': () => undefined,
      pan: () => undefined,
      marquee: () => undefined,
      'slot-drag': (slotDragState) => {
        if (event.pointerId !== slotDragState.pointerId) {
          return
        }
        if (slotDragState.moved) {
          this.completeSlotDrag()
        }
        finishSlotDragInteraction(this.interactionActor)
        this.callbacks.onSelectionChange?.(this.getSelectionState())
        this.dragPreview.clear()
        this.updateCanvasCursor()
      },
    })
  }

  private readonly handlePointerUp = (event: FederatedPointerEvent) => {
    return matchInteraction(this.interactionState, {
      idle: () => undefined,
      'node-drag': (dragState) => {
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
      },
      pan: (panState) => {
        if (event.pointerId !== panState.pointerId) {
          return
        }

        if (shouldClearSelectionOnPanPointerUp(this.interactionState)) {
          this.clearSelectionState()
        }
        finishPanInteraction(this.interactionActor)
        this.updateCanvasCursor()
        return
      },
      marquee: (marqueeState) => {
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
      },
      'slot-drag': () => undefined,
    })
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
    setInteractionSpacePressed(this.interactionActor, value)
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
    if (!view || view.isDestroyed() || !this.canApplyView()) {
      return
    }

    view.invalidateTransform(this.world)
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
        if (view.applyTitleScale(scale)) {
          this.redrawNodeFrame(index)
        }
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
    this.app.canvas.style.cursor = resolveInteractionUiState(this.interactionState).cursor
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
      if (!this.shouldProcessEdge(index)) {
        continue
      }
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
        state.registry = buildSegmentRegistry(this.getRenderableEdgeViews())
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
        const routeNodes = this.getRouteNodes()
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
          view.applyOffsetPlans({
            plans,
            nodes: routeNodes.nodes,
            getNodeHeight: (nodeIndex) => routeNodes.getNodeHeight(nodeIndex),
          })
          this.redrawEdge(linkIndex)
        }

        state.phase = 'idle'
        break
      }
    }
  }

  private readonly processDashAnimation = () => {
    const viewState = this.getEditorGraphViewState()
    if (!viewState.hasContext) {
      return
    }

    const deltaMS = this.app.ticker.deltaMS
    this.dashOffset = (this.dashOffset + DASH_SPEED * deltaMS) % EDGE_DASH_CYCLE

    for (const [index] of this.edgeViews) {
      if (viewState.getEdgeFlags(index).animateDash) {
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
      const current = view.getAlpha()
      if (Math.abs(current - target) < ALPHA_EPSILON) {
        view.setAlpha(target)
      } else {
        view.setAlpha(current + (target - current) * ALPHA_LERP_SPEED)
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
    const padded = this.getPaddedVisibleWorldBounds()

    for (const [index, view] of this.nodeViews) {
      const [x, y] = this.getNodePosition(index)
      const visible = view.intersects(padded, x, y)
      view.setVisible(visible)
    }

    for (const [index, view] of this.edgeViews) {
      const visible = this.shouldProcessEdge(index, padded)
      view.setVisible(visible)
      if (visible && !view.hasSegments()) {
        this.enqueueEdgeRoute(index)
      }
    }

    if (this.hoveredSlot !== null) {
      const hoveredSlotView = this.nodeViews.get(this.hoveredSlot.nodeIndex)
      if (!hoveredSlotView?.isVisible()) {
        this.setHoveredSlot(null)
      }
    }

    if (this.hoveredNode !== null) {
      const hoveredNodeView = this.nodeViews.get(this.hoveredNode)
      if (!hoveredNodeView?.isVisible()) {
        this.setHoveredNode(null)
      }
    }

    if (this.hoveredLink !== null) {
      const hoveredEdgeView = this.edgeViews.get(this.hoveredLink)
      if (!hoveredEdgeView?.isVisible()) {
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

  private enqueueObstacleAffectedRoutes(
    dragState: NodeDragState,
    nextPositions: Map<number, [number, number]>,
  ) {
    const affectedBounds = this.getDraggedNodeObstacleBounds(dragState, nextPositions)
    if (!affectedBounds) {
      return
    }

    for (const [linkIndex, edgeView] of this.edgeViews) {
      if (edgeView.intersects(affectedBounds)) {
        this.enqueueEdgeRoute(linkIndex)
      }
    }
  }

  private getDraggedNodeObstacleBounds(
    dragState: NodeDragState,
    nextPositions: Map<number, [number, number]>,
  ) {
    let bounds: Rectangle | null = null

    for (const nodeIndex of dragState.nodeIndexes) {
      const [originX, originY] = dragState.originPositions.get(nodeIndex) ?? this.getNodePosition(nodeIndex)
      const [nextX, nextY] = nextPositions.get(nodeIndex) ?? [originX, originY]
      const width = this.getNodeWidth(nodeIndex)
      const height = this.getNodeHeight(nodeIndex)
      const rect = new Rectangle(
        Math.min(originX, nextX) - DRAG_REROUTE_PADDING,
        Math.min(originY, nextY) - DRAG_REROUTE_PADDING,
        Math.abs(nextX - originX) + width + DRAG_REROUTE_PADDING * 2,
        Math.abs(nextY - originY) + height + DRAG_REROUTE_PADDING * 2,
      )

      if (!bounds) {
        bounds = rect
        continue
      }

      const minX = Math.min(bounds.x, rect.x)
      const minY = Math.min(bounds.y, rect.y)
      const maxX = Math.max(bounds.x + bounds.width, rect.x + rect.width)
      const maxY = Math.max(bounds.y + bounds.height, rect.y + rect.height)
      bounds = new Rectangle(minX, minY, maxX - minX, maxY - minY)
    }

    return bounds
  }

  private getNodeWidth(index: number) {
    return this.nodeViews.get(index)?.width ?? NODE_WIDTH
  }

  private getNodeHeight(index: number) {
    return this.nodeViews.get(index)?.height ?? NODE_HEIGHT
  }

  private resolveSliceRootNodeIndexes(nodeIndexes: number[]) {
    return nodeIndexes.filter((nodeIndex, index) =>
      this.store.nodes[nodeIndex] &&
      nodeIndexes.indexOf(nodeIndex) === index,
    )
  }

  private applySliceDocument(parentStore: GraphStore, sliceDocument: SliceDocumentData) {
    this.stopViewAnimation()
    this.cancelPendingViewSync()
    this.resetInteractionState()
    this.store = new GraphStore(sliceDocument.data)
    this.sliceState = {
      parentStore,
      rootLocalNodeIndexes: sliceDocument.rootLocalNodeIndexes,
      localToGlobalNodeIndexes: sliceDocument.localToGlobalNodeIndexes,
      originalVisibleGlobalNodeIndexes: sliceDocument.originalVisibleGlobalNodeIndexes,
      originalVisibleGlobalLinkIndexes: sliceDocument.originalVisibleGlobalLinkIndexes,
      previousView: this.getViewState(),
    }
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.applyNodeSelection(
      sliceDocument.rootLocalNodeIndexes,
      sliceDocument.rootLocalNodeIndexes[sliceDocument.rootLocalNodeIndexes.length - 1] ?? null,
      false,
    )
    this.syncViewTo(this.getFitView())
    this.refreshHighlights()
    this.refreshVisibility()
    this.emitSliceChange()
  }

  private updateNodeLayout(index: number) {
    const view = this.nodeViews.get(index)
    if (!view) {
      return
    }
    view.updateLayout()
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

  private getDragTargetColor(): number {
    return getDragTargetColor(
      this.slotDragState?.relIndex ?? -1,
      (index) => this.store.getRelationColor(index),
    )
  }

  private selectSlotConnection(
    nodeIndex: number,
    side: SlotSide,
    slotIndex: number,
    assignments: ConnectorAssignment[],
  ) {
    const node = this.nodeViews.get(nodeIndex)
    const linkIndex = node?.selectSlotConnection(side, slotIndex, assignments) ?? null
    if (linkIndex !== null) {
      this.applyLinkSelection(linkIndex)
    }
  }

  private drawDragPreview() {
    this.dragPreview.clear()
    if (!this.slotDragState || !this.slotDragState.moved) return

    if (this.slotDragState.linkIndex !== null) {
      return
    }

    const { anchorX, anchorY, currentX, currentY, relIndex, sourceSide, target } = this.slotDragState
    const color = relIndex >= 0 ? this.store.getRelationColor(relIndex) : 0x7bd0ff
    const thickness = getEdgeThicknessForZoom(this.zoom)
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

    const sourceNodeView = this.nodeViews.get(link[0])
    const targetNodeView = this.nodeViews.get(link[2])
    if (!sourceNodeView || !targetNodeView) {
      return null
    }

    const [fromX, fromY] = this.getNodePosition(link[0])
    const [toX, toY] = this.getNodePosition(link[2])
    const fixedSource = dragState.role === 'target'
      ? sourceNodeView.resolveLinkEndpoint({
        nodes: this.getGraphNodes(),
        otherNodeIndex: dragState.sourceNodeIndex,
        linkIndex,
        role: 'source',
        nodeX: fromX,
        nodeY: fromY,
        sideAssignments: this.getConnectorAssignments(link[0]),
        getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(link[0], sideIndex, assignments),
        getNodeHeight: (nodeIndex) => this.getNodeHeight(nodeIndex),
      })
      : null
    const fixedTarget = dragState.role === 'source'
      ? targetNodeView.resolveLinkEndpoint({
        nodes: this.getGraphNodes(),
        otherNodeIndex: dragState.sourceNodeIndex,
        linkIndex,
        role: 'target',
        nodeX: toX,
        nodeY: toY,
        sideAssignments: this.getConnectorAssignments(link[2]),
        getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(link[2], sideIndex, assignments),
        getNodeHeight: (nodeIndex) => this.getNodeHeight(nodeIndex),
      })
      : null

    return getDraggedExistingLinkEndpoints({
      dragState,
      linkIndex,
      fixedSource,
      fixedTarget,
    })
  }

  private completeSlotDrag() {
    if (!this.slotDragState) return
    let resultingLinkIndex: number | null = null

    const dragState = this.slotDragState.linkIndex === null &&
      this.slotDragState.relIndex < 0 &&
      this.slotDragState.target &&
      this.slotDragState.target.nodeIndex !== this.slotDragState.sourceNodeIndex
      ? {
        ...this.slotDragState,
        relIndex: this.store.ensureRelationType('relates_to'),
      }
      : this.slotDragState

    const draggedLink = this.slotDragState.linkIndex !== null
      ? this.store.links[this.slotDragState.linkIndex] ?? null
      : null
    const keptNodeIndex = draggedLink
      ? (dragState.role === 'source' ? draggedLink[2] : draggedLink[0])
      : null
    const fixedEndpoint = keptNodeIndex !== null
      ? this.nodeViews.get(keptNodeIndex)?.resolveFixedEndpointAssignment(
        dragState,
        draggedLink,
        this.getConnectorAssignments(keptNodeIndex),
      ) ?? null
      : null
    const resolution = resolveSlotDragResolution({
      dragState,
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
    this.callbacks.onGraphChange?.()
  }

  private findSlotAt(worldX: number, worldY: number, excludeNodeIndex: number): SlotDragTarget | null {
    const dragLinkIndex = this.slotDragState?.linkIndex ?? null

    for (const [index, nodeView] of this.nodeViews) {
      if (dragLinkIndex === null && index === excludeNodeIndex) continue
      const node = this.store.nodes[index]
      if (!node) continue
      const [nx, ny] = this.getNodePosition(index)
      const target = nodeView.findSlotDragTarget({
        nodeX: nx,
        nodeY: ny,
        worldX,
        worldY,
        dragLinkIndex,
        sideAssignments: this.getConnectorAssignments(index),
        getRenderedSlotCount: (sideIndex, assignments) => this.getRenderedSlotCount(index, sideIndex, assignments),
      })
      if (target) {
        return target
      }
    }

    return null
  }

  private getNodeIndexAtExpandedBoundsPoint(worldX: number, worldY: number, excludeNodeIndex: number) {
    const dragLinkIndex = this.slotDragState?.linkIndex ?? null

    for (const [index, nodeView] of this.nodeViews) {
      if (dragLinkIndex === null && index === excludeNodeIndex) {
        continue
      }

      const node = this.store.nodes[index]
      if (!node) {
        continue
      }

      const [nx, ny] = this.getNodePosition(index)
      if (nodeView.containsExpandedBounds(worldX, worldY, nx, ny)) {
        return index
      }
    }

    return null
  }

  private getVisibleNodeIndexes() {
    return this.store.nodes.map((_, index) => index)
  }

  private getVisibleLinkIndexes() {
    return this.store.links.map((_, index) => index)
  }

  private getGraphNodes() {
    return this.store.nodes
  }

  private getOutgoingLinks() {
    return this.store.outgoing
  }

  private getIncomingLinks() {
    return this.store.incoming
  }

  private getNodePosition(index: number): [number, number] {
    const node = this.store.nodes[index]
    return node ? node[3] : [0, 0]
  }

  private setNodePosition(index: number, x: number, y: number) {
    this.store.moveNode(index, x, y)
  }

  private getRouteNodes() {
    return {
      nodes: this.store.nodes,
      getNodeHeight: (index: number) => this.getNodeHeight(index),
    }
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
    return this.getSelectedNodeSetForState(this.interactionState)
  }

  private getSelectedNodeSetForState(state: EditorInteractionState) {
    return getResolvedSelectedNodeSet(state)
  }

  private handleInteractionStateChange(previous: EditorInteractionState, next: EditorInteractionState) {
    const previousUi = resolveInteractionUiState(previous)
    const nextUi = resolveInteractionUiState(next)
    if (previousUi.cursor !== nextUi.cursor) {
      this.updateCanvasCursor()
    }

    const previousHighlights = this.getHighlightTargetsForState(previous)
    const nextHighlights = this.getHighlightTargetsForState(next)
    if (!areHighlightTargetsEqual(previousHighlights, nextHighlights)) {
      this.refreshHighlights()
      return
    }

    const previousViewState = this.getEditorGraphViewState(previous)
    const nextViewState = this.getEditorGraphViewState(next)

    for (const [nodeIndex, view] of this.nodeViews) {
      const previousRenderState = previousViewState.getNodeRenderState(nodeIndex)
      const nextRenderState = nextViewState.getNodeRenderState(nodeIndex)
      const previousSlotsVisible = previousRenderState.slotsActive && previousUi.slotVisualsVisible
      const nextSlotsVisible = nextRenderState.slotsActive && nextUi.slotVisualsVisible
      const previousHitAreas = previousRenderState.slotsActive && previousUi.slotHitAreasActive
      const nextHitAreas = nextRenderState.slotsActive && nextUi.slotHitAreasActive
      const previousCursor = previousRenderState.hoveredSlot ? 'crosshair' : 'grab'
      const nextCursor = nextRenderState.hoveredSlot ? 'crosshair' : 'grab'

      if (
        !areNodeRenderStatesEqual(previousRenderState, nextRenderState) ||
        previousSlotsVisible !== nextSlotsVisible ||
        previousHitAreas !== nextHitAreas ||
        previousCursor !== nextCursor
      ) {
        view.setCursor(nextCursor)
        this.redrawNodeFrame(nodeIndex)
      }
    }

  }

  private getEditorGraphViewState(state: EditorInteractionState = this.interactionState) {
    const selectedNodes = this.getSelectedNodeSetForState(state)
    const selectedLink = getInteractionSelectedLink(state)
    const hoveredLink = getInteractionHoveredLink(state)

    return buildEditorGraphViewState({
      selectedNodes,
      selectedLink,
      hoveredNode: getInteractionHoveredNode(state),
      hoveredLink,
      hoveredSlot: getInteractionHoveredSlot(state),
      slotDrag: getSlotDragState(state),
      disableSelectionEdgeContext: this.shouldDisableSelectionEdgeContext(selectedNodes, selectedLink, hoveredLink),
      getNodeIndexAtPoint: (worldX, worldY, excludeNodeIndex) =>
        this.getNodeIndexAtExpandedBoundsPoint(worldX, worldY, excludeNodeIndex),
      links: this.store.links,
      getConnectedNodesForSelection: (selectedNodes) => this.getConnectedNodesForSelection(selectedNodes),
      getConnectedLinksForSelection: (selectedNodes) => this.getConnectedLinksForSelection(selectedNodes),
    })
  }

  private getHighlightTargetsForState(state: EditorInteractionState) {
    const selectedNodes = this.getSelectedNodeSetForState(state)
    const selectedLink = getInteractionSelectedLink(state)
    const hoveredLink = getInteractionHoveredLink(state)
    return computeHighlightTargets({
      selectedNodes,
      selectedLink,
      hoveredLink,
      hoveredNode: getInteractionHoveredNode(state),
      disableSelectionEdgeContext: this.shouldDisableSelectionEdgeContext(selectedNodes, selectedLink, hoveredLink),
      links: this.store.links,
      nodeIndexes: this.nodeViews.keys(),
      dimNodeAlpha: DIM_NODE_ALPHA,
      getConnectedNodesForSelection: (nodes) => this.getConnectedNodesForSelection(nodes),
      getConnectedLinksForSelection: (nodes) => this.getConnectedLinksForSelection(nodes),
    })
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
    setInteractionNodeSelection(this.interactionActor, nodeIndexes, selectedNodeIndex)
    if (notify) {
      this.callbacks.onSelectionChange?.(this.getSelectionState())
    }
  }

  private applyLinkSelection(linkIndex: number | null, notify = true) {
    setInteractionLinkSelection(this.interactionActor, linkIndex)
    if (notify) {
      this.callbacks.onSelectionChange?.(this.getSelectionState())
    }
  }

  private clearSelectionState(notify = true) {
    clearInteractionSelection(this.interactionActor)
    if (notify) {
      this.callbacks.onSelectionChange?.(this.getSelectionState())
    }
  }

  setSingleNodeSelection(index: number | null, notify = false) {
    this.applyNodeSelection(index === null ? [] : [index], index, notify)
  }

  private clearHoverFeedback() {
    clearHoverState(this.interactionActor)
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
    updateHoveredNode(this.interactionActor, this.interactionState, index)
  }

  setHoveredLink(index: number | null) {
    updateHoveredLink(this.interactionActor, this.interactionState, index)
  }

  private setHoveredSlot(slot: HoveredSlotState | null) {
    updateHoveredSlot(this.interactionActor, this.interactionState, slot)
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
      slotConfig: this.store.getSlotConfigForHeight(this.getNodeHeight(nodeIndex)),
      nodeWidth: NODE_WIDTH,
      getNodeHeight: (index) => this.getNodeHeight(index),
    })
    this.connectorAssignments.set(nodeIndex, resolved)
    return resolved
  }

  private getPaddedVisibleWorldBounds() {
    const visibleWorld = getVisibleWorldBounds(this.getViewState(), this.app.screen)
    return new Rectangle(
      visibleWorld.x - WORLD_PADDING,
      visibleWorld.y - WORLD_PADDING,
      visibleWorld.width + WORLD_PADDING * 2,
      visibleWorld.height + WORLD_PADDING * 2,
    )
  }

  private isNodeInBounds(nodeIndex: number, bounds: Rectangle) {
    const view = this.nodeViews.get(nodeIndex)
    if (!view) {
      return false
    }

    const [x, y] = this.getNodePosition(nodeIndex)
    return view.intersects(bounds, x, y)
  }

  private doesLinkEndpointBoundsIntersect(linkIndex: number, bounds: Rectangle) {
    const link = this.store.links[linkIndex]
    if (!link) {
      return false
    }

    return (
      this.isNodeInBounds(link[0], bounds) ||
      this.isNodeInBounds(link[2], bounds)
    )
  }

  private shouldProcessEdge(index: number, bounds = this.getPaddedVisibleWorldBounds()) {
    const connection = this.edgeViews.get(index)
    if (!connection) {
      return false
    }

    const selectedLink = getInteractionSelectedLink(this.interactionState)
    const draggedLinkIndex = this.slotDragState?.linkIndex ?? null
    if (selectedLink === index || this.hoveredLink === index || draggedLinkIndex === index) {
      return true
    }

    if (connection.hasSegments() && connection.intersects(bounds)) {
      return true
    }

    return this.doesLinkEndpointBoundsIntersect(index, bounds)
  }

  private getRenderableEdgeViews() {
    const renderable = new Map<number, GraphEditorConnection>()
    for (const [index, view] of this.edgeViews) {
      if (!view.isVisible() || !view.hasSegments()) {
        continue
      }
      renderable.set(index, view)
    }
    return renderable
  }

  private shouldDisableSelectionEdgeContext(
    selectedNodes: Set<number>,
    selectedLink: number | null,
    hoveredLink: number | null,
  ) {
    return (
      selectedLink === null &&
      hoveredLink === null &&
      selectedNodes.size >= BULK_SELECTION_EDGE_CONTEXT_THRESHOLD
    )
  }

  private getRenderedSlotCount(nodeIndex: number, sideIndex: number, assignments: ConnectorAssignment[]) {
    return resolveRenderedSlotCount(this.store.getSlotConfigForHeight(this.getNodeHeight(nodeIndex))[sideIndex], assignments)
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
