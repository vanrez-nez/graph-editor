import {
  Application,
  Container,
  FederatedPointerEvent,
  Graphics,
  Point,
  Rectangle,
  Text,
  TextStyle,
} from 'pixi.js'
import { GraphStore, NODE_HEIGHT, NODE_MAX_HEIGHT, NODE_WIDTH } from './model'
import { debounce } from '../utils'
import {
  type OverlapState,
  createInitialOverlapState,
  buildSegmentRegistry,
  groupByCoordinate,
  detectCollisions,
  computeOffsetPlans,
  applyOffsetPlans,
} from './overlap'

const WORLD_PADDING = 160
const EDGE_THICKNESS = 4
const EDGE_MIN_SCREEN_PX = 2
const EDGE_MAX_SCREEN_PX = 6
const BACKGROUND_GRID = 40
const MIN_ZOOM = 0.2
const MAX_ZOOM = 2.5
const DRAG_THRESHOLD = 5
const ROUTE_PADDING = 16
const ROUTE_SEARCH_MARGIN = 180
const ROUTE_BEND_PENALTY = 56
const ROUTE_OUTER_GAP = 28
const ROUTE_STUB_LENGTH = 40
const ROUTE_GUIDE_PENALTY = 0.2
const FAST_ROUTE_NODE_THRESHOLD = 180
const FAST_ROUTE_EDGE_THRESHOLD = 700
const EDGE_ROUTE_BUDGET_MS = 4
const EDGE_ROUTE_MAX_PER_FRAME = 8
const VIEW_ANIMATION_MS = 220
const DASH_LENGTH = 14
const DASH_GAP = 10
const DASH_CYCLE = DASH_LENGTH + DASH_GAP
const DASH_SPEED = 0.06
const ALPHA_LERP_SPEED = 0.18
const ALPHA_EPSILON = 0.005
const DIM_NODE_ALPHA = 0.35
const DIM_EDGE_ALPHA = 0.25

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

type SlotSide = 'top' | 'right' | 'bottom' | 'left'
type LinkRole = 'source' | 'target'

const SIDE_ORDER: SlotSide[] = ['top', 'right', 'bottom', 'left']
const SIDE_VECTORS: Record<SlotSide, [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
}
const INPUT_SLOT_COLOR = 0xd76c6c
const OUTPUT_SLOT_COLOR = 0x4fd487
const EMPTY_SLOT_COLOR = 0x334557

interface NodeView {
  container: Container
  frame: Graphics
  slotLayer: Container
  content: Container
  contentMask: Graphics
  title: Text
  height: number
  slotsActive: boolean
}

interface EdgeView {
  graphics: Graphics
  bounds: Rectangle
  segments: Array<[number, number, number, number]>
}

interface DragState {
  nodeIndex: number
  nodeIndexes: number[]
  pointerId: number
  startScreenX: number
  startScreenY: number
  originPositions: Map<number, [number, number]>
  offsetX: number
  offsetY: number
  moved: boolean
}

interface PanState {
  pointerId: number
  startX: number
  startY: number
  viewX: number
  viewY: number
  moved: boolean
}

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

interface MarqueeState {
  pointerId: number
  startX: number
  startY: number
  currentX: number
  currentY: number
  moved: boolean
  baseSelection: Set<number>
}

interface SlotDragTarget {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
  x: number
  y: number
}

interface SlotPointerTarget {
  side: SlotSide
  slotIndex: number
  assignments: ConnectorAssignment[]
}

interface SlotDragState {
  pointerId: number
  sourceNodeIndex: number
  sourceSide: SlotSide
  sourceSlotIndex: number
  role: LinkRole
  linkIndex: number | null
  relIndex: number
  anchorX: number
  anchorY: number
  currentX: number
  currentY: number
  moved: boolean
  target: SlotDragTarget | null
}

interface EditorCallbacks {
  onSelectionChange?: () => void
  onGraphChange?: () => void
  onDragStart?: () => void
  onDragMove?: () => void
}

interface ConnectorAssignment {
  linkIndex: number
  otherNodeIndex: number
  role: LinkRole
  side: SlotSide
  slotIndex: number
  pinnedSlot?: number
}

interface RoutePoint {
  x: number
  y: number
}

interface RouteRect {
  x: number
  y: number
  width: number
  height: number
}

interface RouteGuides {
  x: number[]
  y: number[]
}

interface HoveredSlot {
  nodeIndex: number
  side: SlotSide
  slotIndex: number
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
  private readonly slotOverrides = new Map<number, {
    sourceSide: SlotSide, sourceSlot: number,
    targetSide: SlotSide, targetSlot: number,
  }>()
  private readonly slotSelectionCycle = new Map<string, number>()
  private readonly queuedEdges: number[] = []
  private readonly queuedEdgeSet = new Set<number>()
  private readonly selectedNodes = new Set<number>()
  private hoveredNode: number | null = null
  private hoveredLink: number | null = null
  private hoveredSlot: HoveredSlot | null = null
  private dragState: DragState | null = null
  private panState: PanState | null = null
  private marqueeState: MarqueeState | null = null
  private slotDragState: SlotDragState | null = null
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
  }

  setStore(store: GraphStore) {
    this.store = store
    this.selectedNodes.clear()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncViewTo(this.getFitView())
    this.refreshHighlights()
  }

  rebuild() {
    this.stopViewAnimation()
    this.selectedNodes.clear()
    this.clearScene()
    this.buildNodes()
    this.buildEdges()
    this.syncView()
    this.refreshHighlights()
    this.refreshVisibility()
  }

  get selectedNodeCount() {
    return this.selectedNodes.size
  }

  fitToGraph() {
    this.animateToView(this.getFitView())
  }

  zoomIn() {
    this.animateZoomAt(this.app.screen.width / 2, this.app.screen.height / 2, this.zoom * 1.15)
  }

  zoomOut() {
    this.animateZoomAt(this.app.screen.width / 2, this.app.screen.height / 2, this.zoom / 1.15)
  }

  refreshNode(index: number) {
    const node = this.store.nodes[index]
    const view = this.nodeViews.get(index)
    if (!node || !view) {
      return
    }

    const [, title, , [x, y]] = node
    view.container.position.set(x, y)
    view.title.text = title
    this.invalidateConnectorAssignments(index)
    this.updateNodeLayout(index)
    this.redrawNodeFrame(index)
    for (const linkIndex of this.store.outgoing[index] ?? []) {
      this.enqueueEdgeRoute(linkIndex, true)
    }
    for (const linkIndex of this.store.incoming[index] ?? []) {
      this.enqueueEdgeRoute(linkIndex, true)
    }
    this.refreshVisibility()
  }

  rebuildEdges() {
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
    const selectedLink = this.store.selectedLink
    const hoveredLink = this.hoveredLink
    const hasContext = selectedNodes.size > 0 || selectedLink !== null || hoveredLink !== null
    const connectedNodes = selectedNodes.size
      ? this.getConnectedNodesForSelection(selectedNodes)
      : selectedLink !== null
        ? getLinkNodeSet(this.store.links[selectedLink])
        : new Set<number>()
    const connectedLinks = selectedNodes.size
      ? this.getConnectedLinksForSelection(selectedNodes)
      : new Set<number>()

    for (const index of this.nodeViews.keys()) {
      this.redrawNodeFrame(index)
      const isSelected = selectedNodes.has(index)
      const isConnected = connectedNodes.has(index)
      const isHovered = this.hoveredNode === index
      const target = !hasContext || isSelected || isConnected || isHovered ? 1 : DIM_NODE_ALPHA
      this.nodeAlphaTargets.set(index, target)
    }
    for (const index of this.edgeViews.keys()) {
      this.redrawEdge(index)
      const isHighlighted = selectedLink !== null
        ? selectedLink === index
        : connectedLinks.has(index)
      const isHovered = hoveredLink === index
      const target = isHighlighted || isHovered ? 1 : DIM_EDGE_ALPHA
      this.edgeAlphaTargets.set(index, target)
    }
  }

  destroy() {
    this.cancelPendingViewSync()
    this.dragPreview.clear()
    this.slotDragState = null
    this.app.ticker.remove(this.processEdgeWork)
    this.app.ticker.remove(this.processOverlapWork)
    this.app.ticker.remove(this.processViewAnimation)
    this.app.ticker.remove(this.processDashAnimation)
    this.app.ticker.remove(this.processAlphaAnimation)
    this.app.canvas.removeEventListener('wheel', this.handleWheel)
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('pointerup', this.handleWindowPointerUp)
  }

  private clearScene() {
    for (const view of this.nodeViews.values()) {
      view.container.destroy({ children: true })
    }
    for (const view of this.edgeViews.values()) {
      view.graphics.destroy()
    }
    this.nodeViews.clear()
    this.edgeViews.clear()
    this.nodeAlphaTargets.clear()
    this.edgeAlphaTargets.clear()
    this.connectorAssignments.clear()
    this.slotOverrides.clear()
    this.queuedEdges.length = 0
    this.queuedEdgeSet.clear()
    this.overlapState = createInitialOverlapState()
    this.overlapDirty = false
    this.marqueeOverlay.clear()
    this.dragPreview.clear()
    this.slotDragState = null
    this.nodeLayer.removeChildren()
    this.edgeLayer.removeChildren()
  }

  private buildNodes() {
    this.store.nodes.forEach(([, titleValue, , [x, y]], index) => {
      const container = new Container()
      container.position.set(x, y)
      container.eventMode = 'static'
      container.cursor = 'grab'
      container.hitArea = new Rectangle(-12, -12, NODE_WIDTH + 24, NODE_HEIGHT + 24)

      const frame = new Graphics()
      const slotLayer = new Container()
      slotLayer.eventMode = 'passive'
      const content = new Container()
      const contentMask = new Graphics()
      const title = new Text({
        text: titleValue,
        style: TITLE_STYLE,
      })
      title.position.set(12, 10)
      title.eventMode = 'none'

      container.addChild(frame)
      content.addChild(title)
      content.mask = contentMask
      container.addChild(contentMask)
      container.addChild(content)
      container.addChild(slotLayer)

      container.on('pointerdown', (event: FederatedPointerEvent) => {
        event.stopPropagation()
        const local = container.toLocal(event.global)
        const slotTarget = this.getSlotPointerTarget(index, local.x, local.y)
        if (slotTarget) {
          this.startSlotDrag(index, slotTarget.side, slotTarget.slotIndex, slotTarget.assignments, event)
          return
        }
        this.startNodeDrag(index, event)
      })
      container.on('pointerenter', () => {
        this.setHoveredNode(index)
      })
      container.on('pointermove', (event: FederatedPointerEvent) => {
        const local = container.toLocal(event.global)
        const slotTarget = this.getSlotPointerTarget(index, local.x, local.y)
        if (slotTarget) {
          this.setHoveredSlot({ nodeIndex: index, side: slotTarget.side, slotIndex: slotTarget.slotIndex })
        } else if (this.hoveredSlot?.nodeIndex === index) {
          this.setHoveredSlot(null)
        }
      })
      container.on('pointerleave', () => {
        if (this.hoveredSlot?.nodeIndex === index) {
          this.setHoveredSlot(null)
        }
        this.setHoveredNode(null)
      })
      container.on('pointertap', (event: FederatedPointerEvent) => {
        if (event.detail < 2) {
          return
        }

        event.stopPropagation()
        this.focusNode(index)
      })

      this.nodeViews.set(index, {
        container,
        frame,
        slotLayer,
        content,
        contentMask,
        title,
        height: NODE_HEIGHT,
        slotsActive: false,
      })
      this.nodeLayer.addChild(container)
      this.updateNodeLayout(index)
      this.redrawNodeFrame(index)
    })
  }

  private buildEdges() {
    this.store.links.forEach((_, index) => {
      const graphics = new Graphics()
      graphics.eventMode = 'static'
      graphics.cursor = 'pointer'
      const debouncedHover = debounce(() => this.setHoveredLink(index), 100)
      graphics.on('pointerover', () => {
        debouncedHover()
      })
      graphics.on('pointerout', () => {
        debouncedHover.cancel()
        this.setHoveredLink(null)
      })
      graphics.on('pointerdown', (event: FederatedPointerEvent) => {
        event.stopPropagation()
        this.selectedNodes.clear()
        this.store.setLinkSelection(index)
        this.refreshHighlights()
        this.callbacks.onSelectionChange?.()
      })
      graphics.on('pointertap', (event: FederatedPointerEvent) => {
        if (event.detail < 2) {
          return
        }

        event.stopPropagation()
        this.focusLink(index)
      })
      this.edgeViews.set(index, {
        graphics,
        bounds: new Rectangle(),
        segments: [],
      })
      this.edgeLayer.addChild(graphics)
      this.enqueueEdgeRoute(index)
    })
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

    const fillColor = isSelected
      ? 0x1f3044
      : isHovered
        ? 0x17212b
        : isConnected
          ? 0x182432
          : 0x11161d
    const strokeColor = isSelected
      ? 0x7bd0ff
      : isHovered
        ? 0x8fb7d3
        : isConnected
          ? 0x4f738f
          : 0x2d3947
    const stripeColor = isSelected
      ? 0x7bd0ff
      : isHovered
        ? 0x7ea9c6
        : isConnected
          ? 0x4a8cb4
          : 0x4d6276

    view.frame.clear()
    view.frame.rect(0, 0, NODE_WIDTH, nodeHeight).fill({ color: fillColor })
    view.frame.rect(0, 0, NODE_WIDTH, nodeHeight).stroke({ width: isHovered && !isSelected ? 2.5 : 2, color: strokeColor })
    view.frame.rect(0, 0, 6, nodeHeight).fill({ color: stripeColor })
    view.frame.rect(0, 0, NODE_WIDTH, 28).fill({ color: 0xffffff, alpha: 0.04 })
    const slotsActive = isSelected || isConnected || isHovered || isHoverLinked
    this.drawSlotMarkers(index, view.frame, slotsActive)
    if (view.slotsActive !== slotsActive) {
      view.slotsActive = slotsActive
      this.redrawSlotHitAreas(index, slotsActive)
    }

    view.title.visible = true

  }

  private redrawSlotHitAreas(index: number, active: boolean) {
    const view = this.nodeViews.get(index)
    if (!view) {
      return
    }

    for (const child of view.slotLayer.removeChildren()) {
      child.destroy({ children: true })
    }

    if (!active || this.zoom < 0.45) {
      return
    }

    const sideAssignments = this.getConnectorAssignments(index)

    SIDE_ORDER.forEach((side, sideIndex) => {
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, this.getNodeHeight(index))
      const grouped = new Map<number, ConnectorAssignment[]>()

      assignments.forEach((assignment) => {
        const slotAssignments = grouped.get(assignment.slotIndex) ?? []
        slotAssignments.push(assignment)
        grouped.set(assignment.slotIndex, slotAssignments)
      })

      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const slotAssignments = grouped.get(slotIndex) ?? []
        const point = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(index))
        const hit = new Graphics()
        const hitSize = Math.max(12, markerSize + 10)
        hit.eventMode = 'static'
        hit.cursor = slotAssignments.length > 1 ? 'pointer' : 'crosshair'
        hit.rect(
          point.x - hitSize / 2,
          point.y - hitSize / 2,
          hitSize,
          hitSize,
        ).fill({ color: 0xffffff, alpha: 0.001 })
        hit.on('pointerdown', (event: FederatedPointerEvent) => {
          event.stopPropagation()
          this.startSlotDrag(index, side, slotIndex, slotAssignments, event)
        })
        hit.on('pointerover', () => {
          this.setHoveredSlot({ nodeIndex: index, side, slotIndex })
        })
        hit.on('pointerout', () => {
          this.setHoveredSlot(null)
        })
        hit.on('pointertap', (event: FederatedPointerEvent) => {
          event.stopPropagation()
          if (!this.slotDragState?.moved) {
            this.selectSlotConnection(index, side, slotIndex, slotAssignments)
          }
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

    const [fromIndex, relIndex, toIndex] = link
    const fromNode = this.store.nodes[fromIndex]
    const toNode = this.store.nodes[toIndex]
    if (!fromNode || !toNode) {
      return
    }

    const sourceSlot = this.getSlotAnchor(fromIndex, toIndex, index, 'source')
    const targetSlot = this.getSlotAnchor(toIndex, fromIndex, index, 'target')

    if (recomputeRoute || !view.segments.length) {
      view.segments = this.routeEdgeSegments(index, fromIndex, toIndex, sourceSlot, targetSlot)
    }
    const segments = view.segments

    const selectedNodes = this.getSelectedNodeSet()
    const selectedLink = this.store.selectedLink
    const hoveredLink = this.hoveredLink
    const connectedLinks = selectedNodes.size ? this.getConnectedLinksForSelection(selectedNodes) : new Set<number>()
    const relationColor = this.store.getRelationColor(relIndex)
    const isHighlighted = selectedLink !== null ? selectedLink === index : connectedLinks.has(index)
    const isHovered = hoveredLink === index
    const hasContext = selectedLink !== null || hoveredLink !== null || selectedNodes.size > 0
    const isActive = isHighlighted || isHovered
    const color = hasContext && !isActive ? '#516378' : relationColor
    const alpha = isActive ? 1 : 0.68
    const baseThickness = isHighlighted || isHovered ? EDGE_THICKNESS + 2 : EDGE_THICKNESS
    const thickness = clamp(baseThickness, EDGE_MIN_SCREEN_PX / this.zoom, EDGE_MAX_SCREEN_PX / this.zoom)

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    for (const child of view.graphics.removeChildren()) {
      child.destroy()
    }
    view.graphics.clear()
    let cumulativeDistance = 0
    for (const [x1, y1, x2, y2] of segments) {
      minX = Math.min(minX, x1, x2)
      minY = Math.min(minY, y1, y2)
      maxX = Math.max(maxX, x1, x2)
      maxY = Math.max(maxY, y1, y2)
      if (isHighlighted || isHovered) {
        cumulativeDistance = drawDashedAxisAlignedSegment(
          view.graphics, x1, y1, x2, y2,
          thickness, color, alpha, cumulativeDistance, this.dashOffset,
        )
      } else {
        drawAxisAlignedSegment(view.graphics, x1, y1, x2, y2, thickness, color, alpha)
      }
    }

    view.bounds = new Rectangle(
      minX - thickness,
      minY - thickness,
      maxX - minX + thickness * 2,
      maxY - minY + thickness * 2,
    )
  }

  private installInteraction() {
    this.app.stage.on('pointerdown', this.handleStagePointerDown)
    this.app.stage.on('pointertap', this.handleStagePointerTap)
    this.app.stage.on('pointerup', this.handlePointerUp)
    this.app.stage.on('pointerupoutside', this.handlePointerUp)
    this.app.stage.on('globalpointermove', this.handlePointerMove)
    window.addEventListener('pointerup', this.handleWindowPointerUp)
  }

  private startNodeDrag(index: number, event: FederatedPointerEvent) {
    this.stopViewAnimation()
    const wasSelected = this.selectedNodes.has(index)

    if (event.shiftKey) {
      this.selectedNodes.add(index)
      this.store.setNodeSelection(index)
    } else if (wasSelected && this.selectedNodes.size > 1) {
      this.store.setNodeSelection(index)
    } else {
      this.selectedNodes.clear()
      this.selectedNodes.add(index)
      this.store.setNodeSelection(index)
    }
    this.refreshHighlights()
    this.callbacks.onSelectionChange?.()

    const worldPoint = this.screenToWorld(event.global.x, event.global.y)
    const [, , , [nodeX, nodeY]] = this.store.nodes[index]
    const nodeIndexes = [...this.selectedNodes]
    this.dragState = {
      nodeIndex: index,
      nodeIndexes,
      pointerId: event.pointerId,
      startScreenX: event.global.x,
      startScreenY: event.global.y,
      originPositions: new Map(
        nodeIndexes.map((nodeIndex) => {
          const [, , , [x, y]] = this.store.nodes[nodeIndex]
          return [nodeIndex, [x, y] as [number, number]]
        }),
      ),
      offsetX: worldPoint.x - nodeX,
      offsetY: worldPoint.y - nodeY,
      moved: false,
    }
    this.updateCanvasCursor()
  }

  private startSlotDrag(
    nodeIndex: number,
    side: SlotSide,
    slotIndex: number,
    slotAssignments: ConnectorAssignment[],
    event: FederatedPointerEvent,
  ) {
    const node = this.store.nodes[nodeIndex]
    const [, , , [nx, ny]] = node
    const sideIndex = SIDE_ORDER.indexOf(side)
    const allAssignments = this.getConnectorAssignments(nodeIndex)
    const slotCount = this.getRenderedSlotCount(sideIndex, allAssignments[side])
    const localPoint = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(nodeIndex))
    const anchorX = nx + localPoint.x
    const anchorY = ny + localPoint.y

    const assignment = slotAssignments[0] ?? null
    const role: LinkRole = assignment
      ? assignment.role
      : (side === 'left' || side === 'top' ? 'target' : 'source')
    const linkIndex = assignment?.linkIndex ?? null
    const relIndex = linkIndex !== null
      ? this.store.links[linkIndex][1]
      : (this.store.relationTypes[0] ? 0 : -1)

    this.slotDragState = {
      pointerId: event.pointerId,
      sourceNodeIndex: nodeIndex,
      sourceSide: side,
      sourceSlotIndex: slotIndex,
      role,
      linkIndex,
      relIndex,
      anchorX,
      anchorY,
      currentX: anchorX,
      currentY: anchorY,
      moved: false,
      target: null,
    }
  }

  private getSlotPointerTarget(nodeIndex: number, localX: number, localY: number): SlotPointerTarget | null {
    const view = this.nodeViews.get(nodeIndex)
    if (!view || !view.slotsActive || this.zoom < 0.45) {
      return null
    }

    const sideAssignments = this.getConnectorAssignments(nodeIndex)
    let bestTarget: SlotPointerTarget | null = null
    let bestDistance = Infinity

    SIDE_ORDER.forEach((side, sideIndex) => {
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, this.getNodeHeight(nodeIndex))
      const grouped = new Map<number, ConnectorAssignment[]>()

      assignments.forEach((assignment) => {
        const slotAssignments = grouped.get(assignment.slotIndex) ?? []
        slotAssignments.push(assignment)
        grouped.set(assignment.slotIndex, slotAssignments)
      })

      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const point = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(nodeIndex))
        const hitSize = Math.max(16, markerSize + 12)
        const dx = localX - point.x
        const dy = localY - point.y
        if (Math.abs(dx) > hitSize / 2 || Math.abs(dy) > hitSize / 2) {
          continue
        }

        const distance = dx * dx + dy * dy
        if (distance < bestDistance) {
          bestDistance = distance
          bestTarget = {
            side,
            slotIndex,
            assignments: grouped.get(slotIndex) ?? [],
          }
        }
      }
    })

    return bestTarget
  }

  private readonly handleStagePointerDown = (event: FederatedPointerEvent) => {
    this.stopViewAnimation()
    if (this.spacePressed) {
      this.panState = {
        pointerId: event.pointerId,
        startX: event.global.x,
        startY: event.global.y,
        viewX: this.viewX,
        viewY: this.viewY,
        moved: false,
      }
      this.updateCanvasCursor()
      return
    }

    if (!event.shiftKey) {
      this.selectedNodes.clear()
      this.store.clearSelection()
      this.refreshHighlights()
      this.callbacks.onSelectionChange?.()
    }

    {
      this.marqueeState = {
        pointerId: event.pointerId,
        startX: event.global.x,
        startY: event.global.y,
        currentX: event.global.x,
        currentY: event.global.y,
        moved: false,
        baseSelection: event.shiftKey ? new Set(this.selectedNodes) : new Set<number>(),
      }
      this.drawMarquee()
      this.updateCanvasCursor()
      return
    }
  }

  private readonly handleStagePointerTap = (event: FederatedPointerEvent) => {
    if (event.detail < 2 || event.target !== this.app.stage) {
      return
    }

    this.animateToView(this.getFitView())
  }

  private readonly handlePointerMove = (event: FederatedPointerEvent) => {
    if (this.slotDragState && event.pointerId === this.slotDragState.pointerId) {
      const worldPoint = this.screenToWorld(event.global.x, event.global.y)
      this.slotDragState.currentX = worldPoint.x
      this.slotDragState.currentY = worldPoint.y

      if (!this.slotDragState.moved) {
        const anchorScreen = this.worldToScreen(this.slotDragState.anchorX, this.slotDragState.anchorY)
        const dx = Math.abs(event.global.x - anchorScreen.x)
        const dy = Math.abs(event.global.y - anchorScreen.y)
        if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) return
        this.slotDragState.moved = true
        this.callbacks.onDragStart?.()
      }

      const previousTarget = this.slotDragState.target
      const newTarget = this.findSlotAt(
        worldPoint.x,
        worldPoint.y,
        this.slotDragState.sourceNodeIndex,
      )
      this.slotDragState.target = newTarget

      if (previousTarget?.nodeIndex !== newTarget?.nodeIndex) {
        if (previousTarget) this.redrawNodeFrame(previousTarget.nodeIndex)
        if (newTarget) this.redrawNodeFrame(newTarget.nodeIndex)
      } else if (previousTarget?.side !== newTarget?.side || previousTarget?.slotIndex !== newTarget?.slotIndex) {
        if (newTarget) this.redrawNodeFrame(newTarget.nodeIndex)
        if (previousTarget) this.redrawNodeFrame(previousTarget.nodeIndex)
      }

      this.drawDragPreview()
      this.updateCanvasCursor()
      return
    }

    if (this.dragState && event.pointerId === this.dragState.pointerId) {
      const movedEnough =
        Math.abs(event.global.x - this.dragState.startScreenX) >= DRAG_THRESHOLD ||
        Math.abs(event.global.y - this.dragState.startScreenY) >= DRAG_THRESHOLD

      if (!this.dragState.moved && !movedEnough) {
        return
      }

      if (!this.dragState.moved) {
        this.callbacks.onDragStart?.()
      }
      this.dragState.moved = true
      this.updateCanvasCursor()
      const worldPoint = this.screenToWorld(event.global.x, event.global.y)
      let nextX = worldPoint.x - this.dragState.offsetX
      let nextY = worldPoint.y - this.dragState.offsetY

      if (this.store.snapEnabled) {
        const snap = this.store.snapSize
        nextX = snapValue(nextX, snap)
        nextY = snapValue(nextY, snap)
      }

      const [originPrimaryX, originPrimaryY] = this.dragState.originPositions.get(this.dragState.nodeIndex)
        ?? this.store.nodes[this.dragState.nodeIndex][3]
      const deltaX = nextX - originPrimaryX
      const deltaY = nextY - originPrimaryY
      const [resolvedDeltaX, resolvedDeltaY] = this.resolveNodeGroupMove(
        this.dragState.nodeIndexes,
        this.dragState.originPositions,
        deltaX,
        deltaY,
      )

      const affectedNodes = new Set<number>()

      for (const nodeIndex of this.dragState.nodeIndexes) {
        const [originX, originY] = this.dragState.originPositions.get(nodeIndex)
          ?? this.store.nodes[nodeIndex][3]
        const resolvedX = originX + resolvedDeltaX
        const resolvedY = originY + resolvedDeltaY
        this.store.moveNode(nodeIndex, resolvedX, resolvedY)
        this.invalidateConnectorAssignments(nodeIndex)
        const nodeView = this.nodeViews.get(nodeIndex)
        nodeView?.container.position.set(resolvedX, resolvedY)
        affectedNodes.add(nodeIndex)

        for (const linkIndex of this.store.outgoing[nodeIndex] ?? []) {
          affectedNodes.add(this.store.links[linkIndex][2])
          this.enqueueEdgeRoute(linkIndex, true)
        }
        for (const linkIndex of this.store.incoming[nodeIndex] ?? []) {
          affectedNodes.add(this.store.links[linkIndex][0])
          this.enqueueEdgeRoute(linkIndex, true)
        }
      }

      for (const nodeIndex of affectedNodes) {
        this.redrawNodeFrame(nodeIndex)
      }

      this.refreshVisibility()
      this.callbacks.onDragMove?.()
      return
    }

    if (this.marqueeState && event.pointerId === this.marqueeState.pointerId) {
      const movedEnough =
        Math.abs(event.global.x - this.marqueeState.startX) >= DRAG_THRESHOLD ||
        Math.abs(event.global.y - this.marqueeState.startY) >= DRAG_THRESHOLD

      if (!this.marqueeState.moved && !movedEnough) {
        return
      }

      this.marqueeState.moved = true
      this.marqueeState.currentX = event.global.x
      this.marqueeState.currentY = event.global.y
      this.applyMarqueeSelection()
      this.drawMarquee()
      this.updateCanvasCursor()
      return
    }

    if (this.panState && event.pointerId === this.panState.pointerId) {
      const movedEnough =
        Math.abs(event.global.x - this.panState.startX) >= DRAG_THRESHOLD ||
        Math.abs(event.global.y - this.panState.startY) >= DRAG_THRESHOLD

      if (!this.panState.moved && !movedEnough) {
        return
      }

      this.panState.moved = true
      this.updateCanvasCursor()
      this.setView(
        this.panState.viewX + (event.global.x - this.panState.startX),
        this.panState.viewY + (event.global.y - this.panState.startY),
        this.zoom,
      )
    }
  }

  private readonly handleWindowPointerUp = (event: PointerEvent) => {
    if (this.slotDragState && event.pointerId === this.slotDragState.pointerId) {
      if (this.slotDragState.moved) {
        this.completeSlotDrag()
      }
      this.slotDragState = null
      this.dragPreview.clear()
      this.updateCanvasCursor()
    }
  }

  private readonly handlePointerUp = (event: FederatedPointerEvent) => {
    if (this.dragState && event.pointerId === this.dragState.pointerId) {
      this.refreshHighlights()

      if (this.dragState.moved) {
        this.callbacks.onGraphChange?.()
      }
      this.dragState = null
      this.updateCanvasCursor()
    }

    if (this.panState && event.pointerId === this.panState.pointerId) {
      if (!this.panState.moved) {
        if (!this.spacePressed) {
          this.selectedNodes.clear()
          this.store.clearSelection()
          this.refreshHighlights()
          this.callbacks.onSelectionChange?.()
        }
      }
      this.panState = null
      this.updateCanvasCursor()
    }

    if (this.marqueeState && event.pointerId === this.marqueeState.pointerId) {
      if (this.marqueeState.moved) {
        this.applyMarqueeSelection(true)
      } else {
        this.selectedNodes.clear()
        for (const nodeIndex of this.marqueeState.baseSelection) {
          this.selectedNodes.add(nodeIndex)
        }
        this.refreshHighlights()
      }
      this.marqueeState = null
      this.marqueeOverlay.clear()
      this.updateCanvasCursor()
    }
  }

  private readonly handleWheel = (event: WheelEvent) => {
    event.preventDefault()
    this.stopViewAnimation()
    const rect = this.app.canvas.getBoundingClientRect()
    const screenX = event.clientX - rect.left
    const screenY = event.clientY - rect.top
    const delta = event.deltaY < 0 ? 1.1 : 0.9
    this.zoomAt(screenX, screenY, this.zoom * delta)
  }

  private readonly handleResize = () => {
    this.app.stage.hitArea = this.app.screen
    this.refreshBackground()
    this.refreshVisibility()
  }

  setSpacePressed(value: boolean) {
    if (this.spacePressed === value) return
    this.spacePressed = value
    this.updateCanvasCursor()
  }

  private zoomAt(screenX: number, screenY: number, nextZoom: number) {
    const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)
    const worldBefore = this.screenToWorld(screenX, screenY)

    this.zoom = clampedZoom
    this.viewX = screenX - worldBefore.x * clampedZoom
    this.viewY = screenY - worldBefore.y * clampedZoom
    this.applyView()
  }

  private animateZoomAt(screenX: number, screenY: number, nextZoom: number) {
    const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)
    const worldBefore = this.screenToWorld(screenX, screenY)
    this.animateToView({
      viewX: screenX - worldBefore.x * clampedZoom,
      viewY: screenY - worldBefore.y * clampedZoom,
      zoom: clampedZoom,
    })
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
      this.store.nodes.map((_, index) => index),
      1,
    )
  }

  private getFitViewForNodes(nodeIndexes: number[], maxZoom = 1.1) {
    if (!nodeIndexes.length) {
      return {
        viewX: this.app.screen.width / 2,
        viewY: this.app.screen.height / 2,
        zoom: 1,
      }
    }

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    nodeIndexes.forEach((index) => {
      const node = this.store.nodes[index]
      if (!node) {
        return
      }

      const [, , , [x, y]] = node
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + NODE_WIDTH)
      maxY = Math.max(maxY, y + this.getNodeHeight(index))
    })

    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return {
        viewX: this.app.screen.width / 2,
        viewY: this.app.screen.height / 2,
        zoom: 1,
      }
    }

    const worldWidth = Math.max(1, maxX - minX + WORLD_PADDING * 2)
    const worldHeight = Math.max(1, maxY - minY + WORLD_PADDING * 2)
    const zoomX = this.app.screen.width / worldWidth
    const zoomY = this.app.screen.height / worldHeight
    const zoom = clamp(Math.min(zoomX, zoomY), MIN_ZOOM, maxZoom)
    const centerX = minX + (maxX - minX) / 2
    const centerY = minY + (maxY - minY) / 2

    return {
      viewX: this.app.screen.width / 2 - centerX * zoom,
      viewY: this.app.screen.height / 2 - centerY * zoom,
      zoom,
    }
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
    this.world._onUpdate()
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
    this.world.position.set(this.viewX, this.viewY)
    this.world.scale.set(this.zoom)
    this.refreshBackground()
    this.refreshVisibility()

    const nextDetailMode = TITLE_SCALE_LEVELS.findIndex(([threshold]) => this.zoom >= threshold)
    if (nextDetailMode !== this.detailMode) {
      this.detailMode = nextDetailMode
      const scale = TITLE_SCALE_LEVELS[nextDetailMode][1]
      TITLE_STYLE.wordWrapWidth = TITLE_WRAP_WIDTH / scale
      for (const [index, view] of this.nodeViews) {
        view.title.scale.set(scale)
        this.redrawNodeFrame(index)
      }
    }
  }

  private updateCanvasCursor() {
    if (this.slotDragState?.moved) {
      this.app.canvas.style.cursor = 'crosshair'
      return
    }

    if ((this.dragState && this.dragState.moved) || (this.panState && this.panState.moved)) {
      this.app.canvas.style.cursor = 'grabbing'
      return
    }

    if (this.marqueeState) {
      this.app.canvas.style.cursor = 'crosshair'
      return
    }

    if (this.dragState) {
      this.app.canvas.style.cursor = 'grab'
      return
    }

    if (this.panState || this.spacePressed) {
      this.app.canvas.style.cursor = 'grab'
      return
    }

    this.app.canvas.style.cursor = 'default'
  }

  private applyMarqueeSelection(notify = false) {
    if (!this.marqueeState) {
      return
    }

    const selection = new Set(this.marqueeState.baseSelection)
    const rect = this.getMarqueeWorldRect()
    if (!rect) {
      return
    }

    this.store.setLinkSelection(null)
    this.store.setNodeSelection(null)

    for (let index = 0; index < this.store.nodes.length; index += 1) {
      const [, , , [x, y]] = this.store.nodes[index]
      const nodeRect = new Rectangle(x, y, NODE_WIDTH, this.getNodeHeight(index))
      if (intersectsRect(rect, nodeRect)) {
        selection.add(index)
      }
    }

    this.selectedNodes.clear()
    for (const nodeIndex of selection) {
      this.selectedNodes.add(nodeIndex)
    }

    const selectionIndexes = [...selection]
    const lastSelected = selectionIndexes.length ? selectionIndexes[selectionIndexes.length - 1] : null
    this.store.setNodeSelection(lastSelected)
    this.refreshHighlights()
    if (notify) {
      this.callbacks.onSelectionChange?.()
    }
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

    const start = this.screenToWorld(this.marqueeState.startX, this.marqueeState.startY)
    const end = this.screenToWorld(this.marqueeState.currentX, this.marqueeState.currentY)
    return new Rectangle(
      Math.min(start.x, end.x),
      Math.min(start.y, end.y),
      Math.abs(end.x - start.x),
      Math.abs(end.y - start.y),
    )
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
    const deltaMS = this.app.ticker.deltaMS
    this.dashOffset = (this.dashOffset + DASH_SPEED * deltaMS) % DASH_CYCLE

    const selectedNodes = this.getSelectedNodeSet()
    const selectedLink = this.store.selectedLink
    const hoveredLink = this.hoveredLink
    const connectedLinks = selectedNodes.size ? this.getConnectedLinksForSelection(selectedNodes) : null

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

    const bounds = this.getVisibleWorldBounds()
    let step = BACKGROUND_GRID

    while (step * this.zoom < 18) {
      step *= 2
    }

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
    const visibleWorld = this.getVisibleWorldBounds()
    const padded = new Rectangle(
      visibleWorld.x - WORLD_PADDING,
      visibleWorld.y - WORLD_PADDING,
      visibleWorld.width + WORLD_PADDING * 2,
      visibleWorld.height + WORLD_PADDING * 2,
    )

    for (const [index, view] of this.nodeViews) {
      const [, , , [x, y]] = this.store.nodes[index]
      const visible = intersectsRect(padded, new Rectangle(x, y, NODE_WIDTH, this.getNodeHeight(index)))
      view.container.visible = visible
    }

    for (const [, view] of this.edgeViews) {
      view.graphics.visible = intersectsRect(padded, view.bounds)
    }
  }

  private getVisibleWorldBounds() {
    return new Rectangle(
      (-this.viewX) / this.zoom,
      (-this.viewY) / this.zoom,
      this.app.screen.width / this.zoom,
      this.app.screen.height / this.zoom,
    )
  }

  private screenToWorld(screenX: number, screenY: number) {
    return new Point((screenX - this.viewX) / this.zoom, (screenY - this.viewY) / this.zoom)
  }

  private worldToScreen(worldX: number, worldY: number) {
    return new Point(worldX * this.zoom + this.viewX, worldY * this.zoom + this.viewY)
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
    const measuredHeight = Math.ceil(titleY + view.title.height + 14)
    const nextHeight = clamp(measuredHeight, NODE_HEIGHT, NODE_MAX_HEIGHT)

    view.title.position.set(12, titleY)
    view.height = nextHeight
    view.container.hitArea = new Rectangle(-12, -12, NODE_WIDTH + 24, nextHeight + 24)

    view.contentMask.clear()
    view.contentMask.rect(10, 8, NODE_WIDTH - 20, nextHeight - 18).fill({ color: 0xffffff, alpha: 1 })
  }

  private resolveNodeMove(
    nodeIndex: number,
    nextX: number,
    nextY: number,
    currentX: number,
    currentY: number,
  ): [number, number] {
    const attempts: Array<[number, number]> = [
      [nextX, nextY],
      [nextX, currentY],
      [currentX, nextY],
      [currentX, currentY],
    ]

    for (const [attemptX, attemptY] of attempts) {
      if (!this.wouldOverlapNode(nodeIndex, attemptX, attemptY)) {
        return [attemptX, attemptY]
      }
    }

    return [currentX, currentY]
  }

  private resolveNodeGroupMove(
    nodeIndexes: number[],
    originPositions: Map<number, [number, number]>,
    deltaX: number,
    deltaY: number,
  ): [number, number] {
    const attempts: Array<[number, number]> = [
      [deltaX, deltaY],
      [deltaX, 0],
      [0, deltaY],
      [0, 0],
    ]

    for (const [attemptX, attemptY] of attempts) {
      if (!this.wouldOverlapNodeGroup(nodeIndexes, originPositions, attemptX, attemptY)) {
        return [attemptX, attemptY]
      }
    }

    return [0, 0]
  }

  private wouldOverlapNode(nodeIndex: number, x: number, y: number) {
    const movingBounds = new Rectangle(x, y, NODE_WIDTH, this.getNodeHeight(nodeIndex))

    for (let index = 0; index < this.store.nodes.length; index += 1) {
      if (index === nodeIndex) {
        continue
      }

      const [, , , [otherX, otherY]] = this.store.nodes[index]
      const otherBounds = new Rectangle(otherX, otherY, NODE_WIDTH, this.getNodeHeight(index))
      if (intersectsRect(movingBounds, otherBounds)) {
        return true
      }
    }

    return false
  }

  private wouldOverlapNodeGroup(
    nodeIndexes: number[],
    originPositions: Map<number, [number, number]>,
    deltaX: number,
    deltaY: number,
  ) {
    const movingSet = new Set(nodeIndexes)
    const movingBounds = nodeIndexes.map((nodeIndex) => {
      const [originX, originY] = originPositions.get(nodeIndex) ?? this.store.nodes[nodeIndex][3]
      return {
        nodeIndex,
        rect: new Rectangle(
          originX + deltaX,
          originY + deltaY,
          NODE_WIDTH,
          this.getNodeHeight(nodeIndex),
        ),
      }
    })

    for (const moving of movingBounds) {
      for (let index = 0; index < this.store.nodes.length; index += 1) {
        if (movingSet.has(index)) {
          continue
        }

        const [, , , [otherX, otherY]] = this.store.nodes[index]
        const otherBounds = new Rectangle(otherX, otherY, NODE_WIDTH, this.getNodeHeight(index))
        if (intersectsRect(moving.rect, otherBounds)) {
          return true
        }
      }
    }

    return false
  }

  private drawSlotMarkers(index: number, graphics: Graphics, active: boolean) {
    if (this.zoom < MIN_ZOOM) {
      return
    }

    const sideAssignments = this.getConnectorAssignments(index)
    const hoveredLink = this.hoveredLink
    const hoveredLinkTuple = hoveredLink !== null ? this.store.links[hoveredLink] : null

    SIDE_ORDER.forEach((side, sideIndex) => {
      const assignments = sideAssignments[side]
      const slotCount = this.getRenderedSlotCount(sideIndex, assignments)
      const markerSize = getSlotMarkerSize(side, slotCount, this.getNodeHeight(index))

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

          graphics.rect(
            point.x - markerSize / 2,
            point.y - markerSize / 2,
            markerSize,
            markerSize,
          ).fill({
            color: isDragTarget ? this.getDragTargetColor() : isEmptyHovered ? 0x4a6070 : EMPTY_SLOT_COLOR,
            alpha: isDragTarget || isEmptyHovered ? 1 : 0.9,
          })

          if (isDragTarget) {
            graphics.rect(
              point.x - markerSize / 2 - 3,
              point.y - markerSize / 2 - 3,
              markerSize + 6,
              markerSize + 6,
            ).stroke({
              width: 1.5,
              color: this.getDragTargetColor(),
              alpha: 0.8,
            })
          }

          if (isEmptyHovered) {
            graphics.rect(
              point.x - markerSize / 2 - 2.5,
              point.y - markerSize / 2 - 2.5,
              markerSize + 5,
              markerSize + 5,
            ).stroke({
              width: 1.5,
              color: 0xaabbcc,
              alpha: 0.9,
            })
          }
        }
      }

      assignments.forEach((assignment) => {
        const point = getBorderSlotPosition(side, assignment.slotIndex, slotCount, this.getNodeHeight(index))
        const isHoverLinkedSlot = hoveredLinkTuple !== null && assignment.linkIndex === hoveredLink
        const isHovered = this.hoveredSlot?.nodeIndex === index &&
          this.hoveredSlot.side === side &&
          this.hoveredSlot.slotIndex === assignment.slotIndex
        graphics.rect(
          point.x - markerSize / 2,
          point.y - markerSize / 2,
          markerSize,
          markerSize,
        ).fill({
          color: assignment.role === 'source' ? this.store.outputConnectorColor : this.store.inputConnectorColor,
          alpha: isHovered || isHoverLinkedSlot ? 1 : this.store.selectedNode === index ? 1 : 0.9,
        })

        if (this.store.selectedNode === index || isHovered || isHoverLinkedSlot) {
          graphics.rect(
            point.x - markerSize / 2 - (isHovered ? 2.5 : isHoverLinkedSlot ? 2 : 1.5),
            point.y - markerSize / 2 - (isHovered ? 2.5 : isHoverLinkedSlot ? 2 : 1.5),
            markerSize + (isHovered ? 5 : isHoverLinkedSlot ? 4 : 3),
            markerSize + (isHovered ? 5 : isHoverLinkedSlot ? 4 : 3),
          ).stroke({
            width: isHovered ? 1.5 : isHoverLinkedSlot ? 1.25 : 1,
            color: isHovered ? 0xffffff : isHoverLinkedSlot ? 0xfff3d6 : 0xf2f6fa,
            alpha: isHovered ? 0.95 : isHoverLinkedSlot ? 0.9 : 0.75,
          })
        }
      })
    })
  }

  private getDragTargetColor(): number {
    if (!this.slotDragState || this.slotDragState.relIndex < 0) return 0x7bd0ff
    const colorStr = this.store.getRelationColor(this.slotDragState.relIndex)
    return typeof colorStr === 'number' ? colorStr : parseInt(colorStr.replace('#', ''), 16)
  }

  private getSlotAnchor(
    nodeIndex: number,
    otherNodeIndex: number,
    linkIndex: number,
    role: LinkRole,
  ) {
    const node = this.store.nodes[nodeIndex]
    if (!node) {
      throw new Error(`Missing node ${nodeIndex}.`)
    }

    const assignment = this.getResolvedConnectorAssignment(nodeIndex, otherNodeIndex, linkIndex, role)
    const side = assignment?.side ?? this.getNodeSide(nodeIndex, otherNodeIndex, role)
    const sideLinks = this.getConnectorAssignments(nodeIndex)[side]
    const sideIndex = SIDE_ORDER.indexOf(side)
    const slotCount = this.getRenderedSlotCount(sideIndex, sideLinks)
    const slotIndex = assignment?.slotIndex ?? 0
    const localPoint = getBorderSlotPosition(side, slotIndex, slotCount, this.getNodeHeight(nodeIndex))
    const [, , , [x, y]] = node

    return {
      x: x + localPoint.x,
      y: y + localPoint.y,
      side,
    }
  }

  private getResolvedConnectorAssignment(
    nodeIndex: number,
    otherNodeIndex: number,
    linkIndex: number,
    role: LinkRole,
  ) {
    const assignments = this.getConnectorAssignments(nodeIndex)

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
    this.selectedNodes.clear()
    this.store.setLinkSelection(assignment.linkIndex)
    this.refreshHighlights()
    this.callbacks.onSelectionChange?.()
  }

  private drawDragPreview() {
    this.dragPreview.clear()
    if (!this.slotDragState || !this.slotDragState.moved) return

    const { anchorX, anchorY, currentX, currentY, relIndex, sourceSide, target } = this.slotDragState
    const color = relIndex >= 0 ? this.store.getRelationColor(relIndex) : 0x7bd0ff
    const thickness = clamp(EDGE_THICKNESS, EDGE_MIN_SCREEN_PX / this.zoom, EDGE_MAX_SCREEN_PX / this.zoom)
    const alpha = target ? 0.8 : 0.5

    const source = { x: anchorX, y: anchorY, side: sourceSide }
    const endX = target ? target.x : currentX
    const endY = target ? target.y : currentY
    const endSide = target ? target.side : this.inferCursorSide(anchorX, anchorY, currentX, currentY, sourceSide)
    const targetEndpoint = { x: endX, y: endY, side: endSide }

    const stub = this.getAdaptiveStubLength(source, targetEndpoint)
    const lead = this.getPortLeadLength(stub)
    const points = buildFallbackRoutePoints(source, targetEndpoint, stub, lead)
    const segments = pointsToSegments(compressRoutePoints(points))
    for (const [x1, y1, x2, y2] of segments) {
      drawAxisAlignedSegment(this.dragPreview, x1, y1, x2, y2, thickness, color, alpha)
    }
  }

  private completeSlotDrag() {
    if (!this.slotDragState) return
    const { sourceNodeIndex, sourceSide, sourceSlotIndex, role, linkIndex, relIndex, target } = this.slotDragState

    if (!target) return
    if (target.nodeIndex === sourceNodeIndex) return
    if (relIndex < 0) return

    if (linkIndex !== null) {
      // Rerouting an existing link — capture the untouched endpoint before rebuild clears cache
      const link = this.store.links[linkIndex]
      const movedIsSource = role === 'source'
      const keptNodeIndex = movedIsSource ? link[2] : link[0]
      const keptRole: LinkRole = movedIsSource ? 'target' : 'source'
      const keptAssignment = this.getResolvedConnectorAssignment(
        keptNodeIndex,
        movedIsSource ? link[0] : link[2],
        linkIndex,
        keptRole,
      )

      if (movedIsSource) {
        this.store.updateLink(linkIndex, target.nodeIndex, link[1], link[2])
        this.slotOverrides.set(linkIndex, {
          sourceSide: target.side,
          sourceSlot: target.slotIndex,
          targetSide: keptAssignment?.side ?? 'left',
          targetSlot: keptAssignment?.slotIndex ?? 0,
        })
      } else {
        this.store.updateLink(linkIndex, link[0], link[1], target.nodeIndex)
        this.slotOverrides.set(linkIndex, {
          sourceSide: keptAssignment?.side ?? 'right',
          sourceSlot: keptAssignment?.slotIndex ?? 0,
          targetSide: target.side,
          targetSlot: target.slotIndex,
        })
      }
    } else {
      let newLinkIndex: number
      if (role === 'source') {
        newLinkIndex = this.store.addLink(sourceNodeIndex, relIndex, target.nodeIndex)
        this.slotOverrides.set(newLinkIndex, {
          sourceSide: sourceSide,
          sourceSlot: sourceSlotIndex,
          targetSide: target.side,
          targetSlot: target.slotIndex,
        })
      } else {
        newLinkIndex = this.store.addLink(target.nodeIndex, relIndex, sourceNodeIndex)
        this.slotOverrides.set(newLinkIndex, {
          sourceSide: target.side,
          sourceSlot: target.slotIndex,
          targetSide: sourceSide,
          targetSlot: sourceSlotIndex,
        })
      }
    }

    this.rebuildEdges()
    this.slotOverrides.clear()
    this.callbacks.onGraphChange?.()
  }

  private findSlotAt(worldX: number, worldY: number, excludeNodeIndex: number): SlotDragTarget | null {
    const snapMargin = 24
    const dragLinkIndex = this.slotDragState?.linkIndex ?? null

    for (const [index] of this.nodeViews) {
      if (index === excludeNodeIndex) continue
      const node = this.store.nodes[index]
      if (!node) continue
      const [, , , [nx, ny]] = node
      const nh = this.getNodeHeight(index)

      if (worldX < nx - snapMargin || worldX > nx + NODE_WIDTH + snapMargin ||
          worldY < ny - snapMargin || worldY > ny + nh + snapMargin) {
        continue
      }

      const sideAssignments = this.getConnectorAssignments(index)

      let bestSlot: SlotDragTarget | null = null
      let bestDist = Infinity
      let bestOccupied = false

      for (let sideIndex = 0; sideIndex < SIDE_ORDER.length; sideIndex++) {
        const side = SIDE_ORDER[sideIndex]
        const assignments = sideAssignments[side]
        const slotCount = this.getRenderedSlotCount(sideIndex, assignments)

        // Build set of occupied slot indexes on this side
        const occupiedSlots = new Set<number>()
        for (const a of assignments) {
          // When rerouting, the dragged link's own slot is not considered occupied
          if (a.linkIndex !== dragLinkIndex) {
            occupiedSlots.add(a.slotIndex)
          }
        }

        for (let slotIndex = 0; slotIndex < slotCount; slotIndex++) {
          const point = getBorderSlotPosition(side, slotIndex, slotCount, nh)
          const slotX = nx + point.x
          const slotY = ny + point.y
          const dist = Math.hypot(worldX - slotX, worldY - slotY)

          if (dist < bestDist) {
            bestDist = dist
            bestOccupied = occupiedSlots.has(slotIndex)
            bestSlot = { nodeIndex: index, side, slotIndex, x: slotX, y: slotY }
          }
        }
      }

      // If the closest slot is occupied, reject — don't auto-pick a farther free slot
      if (bestOccupied) return null

      if (bestSlot) return bestSlot
    }

    return null
  }

  private inferCursorSide(
    anchorX: number, anchorY: number,
    cursorX: number, cursorY: number,
    sourceSide: SlotSide,
  ): SlotSide {
    const dx = cursorX - anchorX
    const dy = cursorY - anchorY

    if (Math.abs(dx) >= Math.abs(dy)) {
      // Horizontal dominant — cursor arrives from left or right
      return dx >= 0 ? 'left' : 'right'
    }
    // Vertical dominant — cursor arrives from top or bottom
    return dy >= 0 ? 'top' : 'bottom'
  }

  getSelectedNodeSet() {
    if (this.selectedNodes.size) {
      return new Set(this.selectedNodes)
    }

    if (this.store.selectedNode !== null) {
      return new Set<number>([this.store.selectedNode])
    }

    return new Set<number>()
  }

  private getConnectedNodesForSelection(selectedNodes: Set<number>) {
    const connected = new Set<number>()
    for (const nodeIndex of selectedNodes) {
      for (const connectedIndex of this.store.getConnectedNodeSet(nodeIndex)) {
        connected.add(connectedIndex)
      }
    }
    return connected
  }

  private getConnectedLinksForSelection(selectedNodes: Set<number>) {
    const connected = new Set<number>()
    for (const nodeIndex of selectedNodes) {
      for (const linkIndex of this.store.getConnectedLinkSet(nodeIndex)) {
        connected.add(linkIndex)
      }
    }
    return connected
  }

  private setHoveredNode(index: number | null) {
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
    if (this.hoveredLink === index) {
      return
    }

    const previousLink = this.hoveredLink
    this.hoveredLink = index
    if (previousLink !== null) {
      for (const nodeIndex of getLinkNodeSet(this.store.links[previousLink])) {
        this.redrawNodeFrame(nodeIndex)
      }
    }
    if (index !== null) {
      for (const nodeIndex of getLinkNodeSet(this.store.links[index])) {
        this.redrawNodeFrame(nodeIndex)
      }
    }
    for (const linkIndex of this.edgeViews.keys()) {
      this.redrawEdge(linkIndex)
    }
  }

  private setHoveredSlot(slot: HoveredSlot | null) {
    if (
      this.hoveredSlot?.nodeIndex === slot?.nodeIndex &&
      this.hoveredSlot?.side === slot?.side &&
      this.hoveredSlot?.slotIndex === slot?.slotIndex
    ) {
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

    const assignments: Array<Omit<ConnectorAssignment, 'side' | 'slotIndex'> & { preferredSide: SlotSide, pinnedSlot?: number }> = []

    for (const linkIndex of this.store.outgoing[nodeIndex] ?? []) {
      const [, , to] = this.store.links[linkIndex]
      const override = this.slotOverrides.get(linkIndex)
      assignments.push({
        linkIndex,
        otherNodeIndex: to,
        role: 'source',
        preferredSide: override ? override.sourceSide : this.getNodeSide(nodeIndex, to, 'source'),
        pinnedSlot: override?.sourceSlot,
      })
    }

    for (const linkIndex of this.store.incoming[nodeIndex] ?? []) {
      const [from] = this.store.links[linkIndex]
      const override = this.slotOverrides.get(linkIndex)
      assignments.push({
        linkIndex,
        otherNodeIndex: from,
        role: 'target',
        preferredSide: override ? override.targetSide : this.getNodeSide(nodeIndex, from, 'target'),
        pinnedSlot: override?.targetSlot,
      })
    }

    assignments.sort((left, right) => {
      if (left.preferredSide !== right.preferredSide) {
        return SIDE_ORDER.indexOf(left.preferredSide) - SIDE_ORDER.indexOf(right.preferredSide)
      }

      const leftOther = this.store.nodes[left.otherNodeIndex]
      const rightOther = this.store.nodes[right.otherNodeIndex]
      const leftValue = projectNodeForSide(leftOther, left.preferredSide, this.getNodeHeight(left.otherNodeIndex))
      const rightValue = projectNodeForSide(rightOther, right.preferredSide, this.getNodeHeight(right.otherNodeIndex))

      if (leftValue !== rightValue) {
        return leftValue - rightValue
      }
      if (left.role !== right.role) {
        return left.role === 'source' ? -1 : 1
      }
      return left.linkIndex - right.linkIndex
    })

    const slotConfig = this.store.slotConfig
    const result: Record<SlotSide, ConnectorAssignment[]> = {
      top: [],
      right: [],
      bottom: [],
      left: [],
    }

    for (const assignment of assignments) {
      const side = assignment.pinnedSlot !== undefined
        ? assignment.preferredSide
        : this.pickConnectorSide(
            assignment.preferredSide,
            assignment.otherNodeIndex,
            nodeIndex,
            result,
            slotConfig,
          )
      result[side].push({
        linkIndex: assignment.linkIndex,
        otherNodeIndex: assignment.otherNodeIndex,
        role: assignment.role,
        side,
        slotIndex: -1,
        pinnedSlot: assignment.pinnedSlot,
      })
    }

    const resolved: Record<SlotSide, ConnectorAssignment[]> = {
      top: [],
      right: [],
      bottom: [],
      left: [],
    }

    SIDE_ORDER.forEach((side, sideIndex) => {
      resolved[side] = this.assignConnectorSlots(nodeIndex, side, result[side], slotConfig[sideIndex])
    })

    this.connectorAssignments.set(nodeIndex, resolved)
    return resolved
  }

  private assignConnectorSlots(
    nodeIndex: number,
    side: SlotSide,
    assignments: ConnectorAssignment[],
    configuredSlots: number,
  ) {
    const slotCount = Math.max(configuredSlots, assignments.length || 1)

    // Separate pinned (user-overridden) from unpinned assignments
    const pinned = assignments.filter((a) => a.pinnedSlot !== undefined)
    const unpinned = assignments.filter((a) => a.pinnedSlot === undefined)

    // Place pinned assignments at their requested slot (clamped to valid range)
    const resolved: ConnectorAssignment[] = []
    const usedSlots = new Set<number>()

    for (const assignment of pinned) {
      const slot = Math.max(0, Math.min(assignment.pinnedSlot!, slotCount - 1))
      resolved.push({ ...assignment, slotIndex: slot })
      usedSlots.add(slot)
    }

    if (unpinned.length === 0) {
      return resolved.sort((left, right) => left.slotIndex - right.slotIndex)
    }

    // Assign unpinned using the original source/target grouping logic
    const sources = unpinned
      .filter((assignment) => assignment.role === 'source')
      .sort((left, right) => this.compareConnectorAssignments(nodeIndex, side, left, right))
    const targets = unpinned
      .filter((assignment) => assignment.role === 'target')
      .sort((left, right) => this.compareConnectorAssignments(nodeIndex, side, left, right))

    // Collect free slots
    const freeSlots: number[] = []
    for (let i = 0; i < slotCount; i++) {
      if (!usedSlots.has(i)) freeSlots.push(i)
    }

    if (!sources.length || !targets.length) {
      const combined = [...sources, ...targets]
      combined.forEach((assignment, index) => {
        resolved.push({ ...assignment, slotIndex: freeSlots[index] ?? index })
      })
    } else {
      // Sources get low free slots, targets get high free slots
      sources.forEach((assignment, index) => {
        resolved.push({ ...assignment, slotIndex: freeSlots[index] ?? index })
      })
      const targetStart = freeSlots.length - targets.length
      targets.forEach((assignment, index) => {
        resolved.push({ ...assignment, slotIndex: freeSlots[targetStart + index] ?? (slotCount - targets.length + index) })
      })
    }

    return resolved.sort((left, right) => left.slotIndex - right.slotIndex)
  }

  private compareConnectorAssignments(
    nodeIndex: number,
    side: SlotSide,
    left: ConnectorAssignment,
    right: ConnectorAssignment,
  ) {
    const leftOther = this.store.nodes[left.otherNodeIndex]
    const rightOther = this.store.nodes[right.otherNodeIndex]
    const leftValue = projectNodeForSide(leftOther, side, this.getNodeHeight(left.otherNodeIndex))
    const rightValue = projectNodeForSide(rightOther, side, this.getNodeHeight(right.otherNodeIndex))

    if (leftValue !== rightValue) {
      return leftValue - rightValue
    }

    const leftDistance = nodeDistanceScore(this.store.nodes[nodeIndex], leftOther, this.getNodeHeight(nodeIndex), this.getNodeHeight(left.otherNodeIndex))
    const rightDistance = nodeDistanceScore(this.store.nodes[nodeIndex], rightOther, this.getNodeHeight(nodeIndex), this.getNodeHeight(right.otherNodeIndex))
    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance
    }

    return left.linkIndex - right.linkIndex
  }

  private getRenderedSlotCount(sideIndex: number, assignments: ConnectorAssignment[]) {
    return Math.max(this.store.slotConfig[sideIndex], assignments.length || 1)
  }

  private pickConnectorSide(
    preferredSide: SlotSide,
    otherNodeIndex: number,
    nodeIndex: number,
    current: Record<SlotSide, ConnectorAssignment[]>,
    slotConfig: [number, number, number, number],
  ): SlotSide {
    const sidePriority = this.getSidePriority(preferredSide, nodeIndex, otherNodeIndex)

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

  private getSidePriority(preferredSide: SlotSide, nodeIndex: number, otherNodeIndex: number) {
    const node = this.store.nodes[nodeIndex]
    const other = this.store.nodes[otherNodeIndex]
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

  private invalidateConnectorAssignments(nodeIndex: number) {
    this.connectorAssignments.delete(nodeIndex)

    for (const linkIndex of this.store.outgoing[nodeIndex] ?? []) {
      const [, , otherNodeIndex] = this.store.links[linkIndex]
      this.connectorAssignments.delete(otherNodeIndex)
    }
    for (const linkIndex of this.store.incoming[nodeIndex] ?? []) {
      const [otherNodeIndex] = this.store.links[linkIndex]
      this.connectorAssignments.delete(otherNodeIndex)
    }
  }

  private routeEdgeSegments(
    linkIndex: number,
    fromIndex: number,
    toIndex: number,
    source: { x: number, y: number, side: SlotSide },
    target: { x: number, y: number, side: SlotSide },
  ) {
    const stub = this.getAdaptiveStubLength(source, target)
    const lead = this.getPortLeadLength(stub)
    const sourceVector = SIDE_VECTORS[source.side]
    const targetVector = SIDE_VECTORS[target.side]
    const sourceStub: RoutePoint = {
      x: source.x + sourceVector[0] * stub,
      y: source.y + sourceVector[1] * stub,
    }
    const targetStub: RoutePoint = {
      x: target.x + targetVector[0] * stub,
      y: target.y + targetVector[1] * stub,
    }
    const sourceLead: RoutePoint = {
      x: sourceStub.x + sourceVector[0] * lead,
      y: sourceStub.y + sourceVector[1] * lead,
    }
    const targetLead: RoutePoint = {
      x: targetStub.x + targetVector[0] * lead,
      y: targetStub.y + targetVector[1] * lead,
    }

    const obstacles = this.getRoutingObstacles(sourceLead, targetLead)
    const guides = this.getRouteGuides(sourceLead, targetLead)
    const useFastRoute =
      this.store.nodes.length >= FAST_ROUTE_NODE_THRESHOLD ||
      this.store.links.length >= FAST_ROUTE_EDGE_THRESHOLD

    const path = useFastRoute ? null : findOrthogonalPath(sourceLead, targetLead, obstacles, guides)
    const rawPoints = path
      ? [
          { x: source.x, y: source.y },
          sourceStub,
          ...path,
          targetStub,
          { x: target.x, y: target.y },
        ]
      : buildSafeFallbackRoutePoints(source, target, stub, lead, obstacles, guides)

    return pointsToSegments(compressRoutePoints(rawPoints))
  }

  private getAdaptiveStubLength(
    source: { x: number, y: number, side: SlotSide },
    target: { x: number, y: number, side: SlotSide },
  ) {
    const deltaX = Math.abs(target.x - source.x)
    const deltaY = Math.abs(target.y - source.y)
    const sourceGap = source.side === 'left' || source.side === 'right' ? deltaX : deltaY
    const targetGap = target.side === 'left' || target.side === 'right' ? deltaX : deltaY
    const availableGap = Math.max(12, Math.min(sourceGap, targetGap))

    return clamp(Math.floor(availableGap / 2), 12, ROUTE_STUB_LENGTH)
  }

  private getPortLeadLength(stub: number) {
    return clamp(Math.floor(stub / 2), 10, 24)
  }

  private getRouteGuides(start: RoutePoint, end: RoutePoint): RouteGuides {
    const midpointX = start.x + (end.x - start.x) / 2
    const midpointY = start.y + (end.y - start.y) / 2

    return {
      x: uniqueNumbers([start.x, end.x, midpointX]).sort((left, right) => left - right),
      y: uniqueNumbers([start.y, end.y, midpointY]).sort((left, right) => left - right),
    }
  }

  private getRoutingObstacles(start: RoutePoint, end: RoutePoint) {
    const bounds = createBoundsFromPoints([start, end], ROUTE_SEARCH_MARGIN)

    return this.store.nodes
      .map(([, , , [x, y]], index) => ({
        index,
        x: x - ROUTE_PADDING,
        y: y - ROUTE_PADDING,
        width: NODE_WIDTH + ROUTE_PADDING * 2,
        height: this.getNodeHeight(index) + ROUTE_PADDING * 2,
      }))
      .filter((rect) => rectsIntersect(bounds, rect))
      .map(({ x, y, width, height }) => ({ x, y, width, height }))
  }

  private getNodeSide(nodeIndex: number, otherNodeIndex: number, role: LinkRole): SlotSide {
    const node = this.store.nodes[nodeIndex]
    const other = this.store.nodes[otherNodeIndex]
    if (!node || !other) {
      return 'right'
    }

    const [, , , [x, y]] = node
    const [, , , [otherX, otherY]] = other
    const centerX = x + NODE_WIDTH / 2
    const centerY = y + this.getNodeHeight(nodeIndex) / 2
    const otherCenterX = otherX + NODE_WIDTH / 2
    const otherCenterY = otherY + this.getNodeHeight(otherNodeIndex) / 2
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
}

function drawAxisAlignedSegment(
  graphics: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: number | string,
  alpha: number,
) {
  if (x1 === x2) {
    const y = Math.min(y1, y2)
    const height = Math.max(1, Math.abs(y2 - y1))
    graphics.rect(x1 - thickness / 2, y - thickness / 2, thickness, height + thickness)
      .fill({ color, alpha })
    return
  }

  const x = Math.min(x1, x2)
  const width = Math.max(1, Math.abs(x2 - x1))
  graphics.rect(x - thickness / 2, y1 - thickness / 2, width + thickness, thickness)
    .fill({ color, alpha })
}

function drawDashedAxisAlignedSegment(
  graphics: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: number | string,
  alpha: number,
  cumulativeDistance: number,
  dashOffset: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const segLength = Math.abs(dx) + Math.abs(dy)
  if (segLength < 1) return cumulativeDistance

  const isVertical = x1 === x2
  const dir = isVertical ? (dy > 0 ? 1 : -1) : (dx > 0 ? 1 : -1)

  let travelled = 0
  const startPhase = ((cumulativeDistance - dashOffset) % DASH_CYCLE + DASH_CYCLE) % DASH_CYCLE

  let phase = startPhase
  while (travelled < segLength) {
    const inDash = phase < DASH_LENGTH
    const phaseRemaining = inDash ? DASH_LENGTH - phase : DASH_GAP - (phase - DASH_LENGTH)
    const step = Math.min(phaseRemaining, segLength - travelled)

    if (inDash) {
      const t0 = travelled
      const t1 = travelled + step
      if (isVertical) {
        const ry = y1 + dir * t0
        const rh = dir * step
        const top = Math.min(ry, ry + rh)
        graphics.rect(x1 - thickness / 2, top, thickness, Math.abs(rh))
          .fill({ color, alpha })
      } else {
        const rx = x1 + dir * t0
        const rw = dir * step
        const left = Math.min(rx, rx + rw)
        graphics.rect(left, y1 - thickness / 2, Math.abs(rw), thickness)
          .fill({ color, alpha })
      }
    }

    travelled += step
    phase = (phase + step) % DASH_CYCLE
  }

  return cumulativeDistance + segLength
}

function intersectsRect(a: Rectangle, b: Rectangle) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

function getScreenRect(x1: number, y1: number, x2: number, y2: number) {
  return new Rectangle(
    Math.min(x1, x2),
    Math.min(y1, y2),
    Math.abs(x2 - x1),
    Math.abs(y2 - y1),
  )
}

function snapValue(value: number, snap: number) {
  return Math.round(value / snap) * snap
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function lerp(from: number, to: number, progress: number) {
  return from + (to - from) * progress
}

function easeOutCubic(value: number) {
  const inverse = 1 - value
  return 1 - inverse * inverse * inverse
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

function uniqueNumbers(values: number[]) {
  return values.filter((value, index) => values.indexOf(value) === index)
}

function rectsIntersect(a: RouteRect, b: RouteRect) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

function createBoundsFromPoints(points: RoutePoint[], margin: number): RouteRect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  return {
    x: minX - margin,
    y: minY - margin,
    width: maxX - minX + margin * 2,
    height: maxY - minY + margin * 2,
  }
}

function createBoundsFromRects(rects: RouteRect[], margin: number): RouteRect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }

  return {
    x: minX - margin,
    y: minY - margin,
    width: maxX - minX + margin * 2,
    height: maxY - minY + margin * 2,
  }
}

function projectNodeForSide(
  node: ReturnType<GraphStore['nodes']['at']>,
  side: SlotSide,
  nodeHeight = NODE_HEIGHT,
) {
  if (!node) {
    return 0
  }

  const [, , , [x, y]] = node
  if (side === 'left' || side === 'right') {
    return y + nodeHeight / 2
  }
  return x + NODE_WIDTH / 2
}

function nodeDistanceScore(
  node: ReturnType<GraphStore['nodes']['at']>,
  other: ReturnType<GraphStore['nodes']['at']>,
  nodeHeight = NODE_HEIGHT,
  otherHeight = NODE_HEIGHT,
) {
  if (!node || !other) {
    return 0
  }

  const [, , , [x, y]] = node
  const [, , , [otherX, otherY]] = other
  const centerX = x + NODE_WIDTH / 2
  const centerY = y + nodeHeight / 2
  const otherCenterX = otherX + NODE_WIDTH / 2
  const otherCenterY = otherY + otherHeight / 2

  return Math.abs(otherCenterX - centerX) + Math.abs(otherCenterY - centerY)
}

function getBorderSlotPosition(side: SlotSide, slotIndex: number, slotCount: number, nodeHeight = NODE_HEIGHT) {
  const clampedCount = Math.max(slotCount, 1)
  const padding = side === 'left' || side === 'right' ? 14 : 18
  const usableWidth = Math.max(1, NODE_WIDTH - padding * 2)
  const usableHeight = Math.max(1, nodeHeight - padding * 2)
  const ratio = clampedCount === 1 ? 0.5 : slotIndex / (clampedCount - 1)

  switch (side) {
    case 'top':
      return new Point(padding + usableWidth * ratio, 0)
    case 'right':
      return new Point(NODE_WIDTH, padding + usableHeight * ratio)
    case 'bottom':
      return new Point(padding + usableWidth * ratio, nodeHeight)
    case 'left':
      return new Point(0, padding + usableHeight * ratio)
  }
}

function getSlotMarkerSize(side: SlotSide, slotCount: number, nodeHeight = NODE_HEIGHT) {
  const sideLength = side === 'left' || side === 'right' ? nodeHeight - 28 : NODE_WIDTH - 36
  const spacing = slotCount <= 1 ? sideLength : sideLength / (slotCount - 1)
  return clamp(Math.floor(spacing * 0.55), 6, 16)
}

function buildFallbackRoutePoints(
  source: { x: number, y: number, side: SlotSide },
  target: { x: number, y: number, side: SlotSide },
  stub: number,
  lead = 0,
) {
  const sourceVector = SIDE_VECTORS[source.side]
  const targetVector = SIDE_VECTORS[target.side]
  const sourceStub: RoutePoint = {
    x: source.x + sourceVector[0] * stub,
    y: source.y + sourceVector[1] * stub,
  }
  const targetStub: RoutePoint = {
    x: target.x + targetVector[0] * stub,
    y: target.y + targetVector[1] * stub,
  }
  const sourceLead: RoutePoint = {
    x: sourceStub.x + sourceVector[0] * lead,
    y: sourceStub.y + sourceVector[1] * lead,
  }
  const targetLead: RoutePoint = {
    x: targetStub.x + targetVector[0] * lead,
    y: targetStub.y + targetVector[1] * lead,
  }

  const points: RoutePoint[] = [
    { x: source.x, y: source.y },
    sourceStub,
    sourceLead,
  ]

  if ((source.side === 'left' || source.side === 'right') && (target.side === 'left' || target.side === 'right')) {
    const midX = sourceLead.x + (targetLead.x - sourceLead.x) / 2
    points.push({ x: midX, y: sourceLead.y })
    points.push({ x: midX, y: targetLead.y })
  } else if ((source.side === 'top' || source.side === 'bottom') && (target.side === 'top' || target.side === 'bottom')) {
    const midY = sourceLead.y + (targetLead.y - sourceLead.y) / 2
    points.push({ x: sourceLead.x, y: midY })
    points.push({ x: targetLead.x, y: midY })
  } else if (source.side === 'left' || source.side === 'right') {
    points.push({ x: targetLead.x, y: sourceLead.y })
  } else {
    points.push({ x: sourceLead.x, y: targetLead.y })
  }

  points.push(targetLead)
  points.push(targetStub)
  points.push({ x: target.x, y: target.y })
  return points
}

function buildSafeFallbackRoutePoints(
  source: { x: number, y: number, side: SlotSide },
  target: { x: number, y: number, side: SlotSide },
  stub: number,
  lead: number,
  obstacles: RouteRect[],
  guides: RouteGuides,
) {
  const basic = buildFallbackRoutePoints(source, target, stub, lead)
  if (isRouteClear(basic, obstacles)) {
    return basic
  }

  const sourceVector = SIDE_VECTORS[source.side]
  const targetVector = SIDE_VECTORS[target.side]
  const sourceStub: RoutePoint = {
    x: source.x + sourceVector[0] * stub,
    y: source.y + sourceVector[1] * stub,
  }
  const targetStub: RoutePoint = {
    x: target.x + targetVector[0] * stub,
    y: target.y + targetVector[1] * stub,
  }
  const sourceLead: RoutePoint = {
    x: sourceStub.x + sourceVector[0] * lead,
    y: sourceStub.y + sourceVector[1] * lead,
  }
  const targetLead: RoutePoint = {
    x: targetStub.x + targetVector[0] * lead,
    y: targetStub.y + targetVector[1] * lead,
  }

  const bounds = obstacles.length
    ? createBoundsFromRects(obstacles, ROUTE_OUTER_GAP)
    : createBoundsFromPoints([sourceLead, targetLead], ROUTE_OUTER_GAP)

  const candidates: RoutePoint[][] = [
    [
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: sourceLead.x, y: bounds.y },
      { x: targetLead.x, y: bounds.y },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ],
    [
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: sourceLead.x, y: bounds.y + bounds.height },
      { x: targetLead.x, y: bounds.y + bounds.height },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ],
    [
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: bounds.x, y: sourceLead.y },
      { x: bounds.x, y: targetLead.y },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ],
    [
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: bounds.x + bounds.width, y: sourceLead.y },
      { x: bounds.x + bounds.width, y: targetLead.y },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ],
  ]

  const laneYValues = uniqueNumbers([
    bounds.y,
    bounds.y + bounds.height,
    ...guides.y,
    ...obstacles.flatMap((rect) => [rect.y - ROUTE_OUTER_GAP, rect.y + rect.height + ROUTE_OUTER_GAP]),
  ])
  const laneXValues = uniqueNumbers([
    bounds.x,
    bounds.x + bounds.width,
    ...guides.x,
    ...obstacles.flatMap((rect) => [rect.x - ROUTE_OUTER_GAP, rect.x + rect.width + ROUTE_OUTER_GAP]),
  ])

  for (const laneY of laneYValues) {
    candidates.push([
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: sourceLead.x, y: laneY },
      { x: targetLead.x, y: laneY },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ])
  }

  for (const laneX of laneXValues) {
    candidates.push([
      { x: source.x, y: source.y },
      sourceStub,
      sourceLead,
      { x: laneX, y: sourceLead.y },
      { x: laneX, y: targetLead.y },
      targetLead,
      targetStub,
      { x: target.x, y: target.y },
    ])
  }

  const validCandidates = candidates
    .filter((candidate) => isRouteClear(compressRoutePoints(candidate), obstacles))

  if (!validCandidates.length) {
    return buildEmergencyRoutePoints(source, target, stub, lead, bounds)
  }

  return validCandidates.reduce((best, candidate) =>
    getRouteScore(compressRoutePoints(candidate)) < getRouteScore(compressRoutePoints(best)) ? candidate : best,
  )
}

function buildEmergencyRoutePoints(
  source: { x: number, y: number, side: SlotSide },
  target: { x: number, y: number, side: SlotSide },
  stub: number,
  lead: number,
  bounds: RouteRect,
) {
  const sourceVector = SIDE_VECTORS[source.side]
  const targetVector = SIDE_VECTORS[target.side]
  const sourceStub: RoutePoint = {
    x: source.x + sourceVector[0] * stub,
    y: source.y + sourceVector[1] * stub,
  }
  const targetStub: RoutePoint = {
    x: target.x + targetVector[0] * stub,
    y: target.y + targetVector[1] * stub,
  }
  const sourceLead: RoutePoint = {
    x: sourceStub.x + sourceVector[0] * lead,
    y: sourceStub.y + sourceVector[1] * lead,
  }
  const targetLead: RoutePoint = {
    x: targetStub.x + targetVector[0] * lead,
    y: targetStub.y + targetVector[1] * lead,
  }

  return [
    { x: source.x, y: source.y },
    sourceStub,
    sourceLead,
    { x: sourceLead.x, y: bounds.y },
    { x: bounds.x, y: bounds.y },
    { x: bounds.x, y: targetLead.y },
    targetLead,
    targetStub,
    { x: target.x, y: target.y },
  ]
}

function findOrthogonalPath(
  start: RoutePoint,
  end: RoutePoint,
  obstacles: RouteRect[],
  guides: RouteGuides,
) {
  const bounds = createBoundsFromPoints([start, end], ROUTE_SEARCH_MARGIN)
  const xValues = new Set<number>([
    bounds.x,
    bounds.x + bounds.width,
    start.x,
    end.x,
    (start.x + end.x) / 2,
    ...guides.x,
  ])
  const yValues = new Set<number>([
    bounds.y,
    bounds.y + bounds.height,
    start.y,
    end.y,
    (start.y + end.y) / 2,
    ...guides.y,
  ])

  for (const obstacle of obstacles) {
    xValues.add(obstacle.x)
    xValues.add(obstacle.x + obstacle.width)
    yValues.add(obstacle.y)
    yValues.add(obstacle.y + obstacle.height)
  }

  const xs = [...xValues].sort((left, right) => left - right)
  const ys = [...yValues].sort((left, right) => left - right)
  const points = new Map<string, RoutePoint>()
  const byY = new Map<number, RoutePoint[]>()
  const byX = new Map<number, RoutePoint[]>()

  for (const x of xs) {
    for (const y of ys) {
      const point = { x, y }
      if (!isRoutePointAvailable(point, obstacles, start, end)) {
        continue
      }
      const key = routePointKey(point)
      points.set(key, point)
      const row = byY.get(y) ?? []
      row.push(point)
      byY.set(y, row)
      const column = byX.get(x) ?? []
      column.push(point)
      byX.set(x, column)
    }
  }

  const startKey = routePointKey(start)
  const endKey = routePointKey(end)
  if (!points.has(startKey) || !points.has(endKey)) {
    return null
  }

  const adjacency = new Map<string, Array<{ key: string, dir: 'h' | 'v', cost: number }>>()
  for (const row of byY.values()) {
    row.sort((left, right) => left.x - right.x)
    connectRouteNeighbors(row, 'h', obstacles, adjacency, guides)
  }
  for (const column of byX.values()) {
    column.sort((left, right) => left.y - right.y)
    connectRouteNeighbors(column, 'v', obstacles, adjacency, guides)
  }

  return runOrthogonalDijkstra(startKey, endKey, points, adjacency)
}

function isRoutePointAvailable(
  point: RoutePoint,
  obstacles: RouteRect[],
  start: RoutePoint,
  end: RoutePoint,
) {
  if ((point.x === start.x && point.y === start.y) || (point.x === end.x && point.y === end.y)) {
    return true
  }
  return !obstacles.some((rect) => pointInsideRect(point, rect))
}

function pointInsideRect(point: RoutePoint, rect: RouteRect) {
  return (
    point.x > rect.x &&
    point.x < rect.x + rect.width &&
    point.y > rect.y &&
    point.y < rect.y + rect.height
  )
}

function connectRouteNeighbors(
  sortedPoints: RoutePoint[],
  dir: 'h' | 'v',
  obstacles: RouteRect[],
  adjacency: Map<string, Array<{ key: string, dir: 'h' | 'v', cost: number }>>,
  guides: RouteGuides,
) {
  for (let index = 1; index < sortedPoints.length; index += 1) {
    const previous = sortedPoints[index - 1]
    const current = sortedPoints[index]
    if (segmentHitsObstacle(previous, current, obstacles)) {
      continue
    }

    const segmentLength = Math.abs(previous.x - current.x) + Math.abs(previous.y - current.y)
    const guidePenalty = getGuidePenalty(previous, current, dir, guides)
    const cost = segmentLength + guidePenalty
    const previousKey = routePointKey(previous)
    const currentKey = routePointKey(current)
    const previousEdges = adjacency.get(previousKey) ?? []
    previousEdges.push({ key: currentKey, dir, cost })
    adjacency.set(previousKey, previousEdges)
    const currentEdges = adjacency.get(currentKey) ?? []
    currentEdges.push({ key: previousKey, dir, cost })
    adjacency.set(currentKey, currentEdges)
  }
}

function segmentHitsObstacle(start: RoutePoint, end: RoutePoint, obstacles: RouteRect[]) {
  return obstacles.some((rect) => orthogonalSegmentIntersectsRect(start, end, rect))
}

function orthogonalSegmentIntersectsRect(start: RoutePoint, end: RoutePoint, rect: RouteRect) {
  if (start.x === end.x) {
    if (!(start.x > rect.x && start.x < rect.x + rect.width)) {
      return false
    }
    const minY = Math.min(start.y, end.y)
    const maxY = Math.max(start.y, end.y)
    return maxY > rect.y && minY < rect.y + rect.height
  }

  if (start.y === end.y) {
    if (!(start.y > rect.y && start.y < rect.y + rect.height)) {
      return false
    }
    const minX = Math.min(start.x, end.x)
    const maxX = Math.max(start.x, end.x)
    return maxX > rect.x && minX < rect.x + rect.width
  }

  return true
}

function routePointKey(point: RoutePoint) {
  return `${point.x}:${point.y}`
}

function getGuidePenalty(
  start: RoutePoint,
  end: RoutePoint,
  dir: 'h' | 'v',
  guides: RouteGuides,
) {
  const guideValues = dir === 'h' ? guides.y : guides.x
  if (!guideValues.length) {
    return 0
  }

  const lineValue = dir === 'h' ? start.y : start.x
  let nearestDistance = Infinity

  for (const guide of guideValues) {
    nearestDistance = Math.min(nearestDistance, Math.abs(lineValue - guide))
  }

  if (!Number.isFinite(nearestDistance) || nearestDistance === 0) {
    return 0
  }

  return nearestDistance * ROUTE_GUIDE_PENALTY
}

function runOrthogonalDijkstra(
  startKey: string,
  endKey: string,
  points: Map<string, RoutePoint>,
  adjacency: Map<string, Array<{ key: string, dir: 'h' | 'v', cost: number }>>,
) {
  type DirState = 'h' | 'v' | 'n'
  type QueueItem = { key: string, dir: DirState, cost: number }

  const distances = new Map<string, number>()
  const previous = new Map<string, string | null>()
  const queue: QueueItem[] = [{ key: startKey, dir: 'n', cost: 0 }]
  distances.set(`${startKey}|n`, 0)
  previous.set(`${startKey}|n`, null)

  while (queue.length) {
    queue.sort((left, right) => left.cost - right.cost)
    const current = queue.shift()!
    const currentStateKey = `${current.key}|${current.dir}`
    if (current.cost !== distances.get(currentStateKey)) {
      continue
    }
    if (current.key === endKey) {
      return rebuildRoutePath(currentStateKey, previous, points)
    }

    for (const edge of adjacency.get(current.key) ?? []) {
      const nextDir = edge.dir
      const bendCost = current.dir !== 'n' && current.dir !== nextDir ? ROUTE_BEND_PENALTY : 0
      const nextCost = current.cost + edge.cost + bendCost
      const nextStateKey = `${edge.key}|${nextDir}`

      if (nextCost >= (distances.get(nextStateKey) ?? Infinity)) {
        continue
      }

      distances.set(nextStateKey, nextCost)
      previous.set(nextStateKey, currentStateKey)
      queue.push({ key: edge.key, dir: nextDir, cost: nextCost })
    }
  }

  return null
}

function rebuildRoutePath(
  endStateKey: string,
  previous: Map<string, string | null>,
  points: Map<string, RoutePoint>,
) {
  const path: RoutePoint[] = []
  let currentStateKey: string | null = endStateKey

  while (currentStateKey) {
    const [pointKey] = currentStateKey.split('|')
    const point = points.get(pointKey)
    if (point) {
      path.push(point)
    }
    currentStateKey = previous.get(currentStateKey) ?? null
  }

  return path.reverse()
}

function compressRoutePoints(points: RoutePoint[]) {
  const compact: RoutePoint[] = []

  for (const point of points) {
    const last = compact[compact.length - 1]
    if (last && last.x === point.x && last.y === point.y) {
      continue
    }
    compact.push(point)

    while (compact.length >= 3) {
      const c = compact[compact.length - 1]
      const b = compact[compact.length - 2]
      const a = compact[compact.length - 3]
      if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) {
        compact.splice(compact.length - 2, 1)
        continue
      }
      break
    }
  }

  return compact
}


function pointsToSegments(points: RoutePoint[]) {
  const segments: Array<[number, number, number, number]> = []

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    if (previous.x === current.x && previous.y === current.y) {
      continue
    }
    segments.push([previous.x, previous.y, current.x, current.y])
  }

  return segments
}

function isRouteClear(points: RoutePoint[], obstacles: RouteRect[]) {
  const segments = pointsToSegments(compressRoutePoints(points))
  return !segments.some(([x1, y1, x2, y2]) =>
    segmentHitsObstacle({ x: x1, y: y1 }, { x: x2, y: y2 }, obstacles),
  )
}

function getRouteScore(points: RoutePoint[]) {
  const compact = compressRoutePoints(points)
  let length = 0

  for (let index = 1; index < compact.length; index += 1) {
    const previous = compact[index - 1]
    const current = compact[index]
    length += Math.abs(previous.x - current.x) + Math.abs(previous.y - current.y)
  }

  const bends = Math.max(0, compact.length - 2)
  return length + bends * ROUTE_BEND_PENALTY
}

function getLinkNodeSet(link: [number, number, number] | undefined) {
  const nodes = new Set<number>()
  if (!link) {
    return nodes
  }

  nodes.add(link[0])
  nodes.add(link[2])
  return nodes
}
