import { Container, Rectangle } from 'pixi.js'
import type { SlotDragState } from '../slotDrag'
import type { ConnectorAssignment, LinkRole, SlotSide } from '../linkSlots'
import {
  createNodeView,
  destroyNodeView,
  type CreateNodeViewParams,
  type NodeView,
} from '../graphScene'
import type { GraphLinkTuple, GraphNodeTuple } from '../model'
import { NODE_HEIGHT, NODE_MAX_HEIGHT, NODE_WIDTH } from '../model'
import { clamp } from '../utils'
import {
  GraphEditorSlots,
  type GraphEditorNodeRenderParams,
} from './editorSlots'

export class GraphEditorNode {
  readonly index: number
  private readonly view: NodeView
  private readonly slots: GraphEditorSlots

  constructor(params: CreateNodeViewParams) {
    this.index = params.index
    this.view = createNodeView(params)
    this.slots = new GraphEditorSlots(this.view)
  }

  get width() {
    return this.view.width
  }

  get height() {
    return this.view.height
  }

  attachTo(container: Container) {
    container.addChild(this.view.container)
  }

  destroy() {
    destroyNodeView(this.view)
  }

  setPosition(x: number, y: number) {
    this.view.container.position.set(x, y)
  }

  setTitle(title: string) {
    this.view.title.text = title
  }

  setVisible(visible: boolean) {
    this.view.container.visible = visible
  }

  setCursor(cursor: string) {
    this.view.container.cursor = cursor
  }

  setAlpha(alpha: number) {
    this.view.container.alpha = alpha
  }

  getAlpha() {
    return this.view.container.alpha
  }

  isVisible() {
    return this.view.container.visible
  }

  isDestroyed() {
    return this.view.container.destroyed
  }

  invalidateTransform(world: Container) {
    if (this.view.container.destroyed) {
      return
    }

    this.view.container._onUpdate?.()
    world._onUpdate?.()
  }

  applyTitleScale(scale: number) {
    if (
      this.view.container.destroyed ||
      this.view.title.destroyed ||
      this.view.title.parent === null ||
      !this.view.title.scale ||
      ((this.view.title.scale as unknown as { _observer?: unknown })._observer == null)
    ) {
      return false
    }

    this.view.title.scale.set(scale)
    return true
  }

  updateLayout() {
    const titleY = 10
    const nextWidth = NODE_WIDTH
    const measuredHeight = Math.ceil(titleY + this.view.title.height + 14)
    const nextHeight = clamp(measuredHeight, NODE_HEIGHT, NODE_MAX_HEIGHT)

    this.view.title.position.set(12, titleY)
    this.view.width = nextWidth
    this.view.height = nextHeight
    this.view.container.hitArea = new Rectangle(-12, -12, nextWidth + 24, nextHeight + 24)

    this.view.contentMask.clear()
    this.view.contentMask.rect(10, 8, nextWidth - 20, nextHeight - 18).fill({ color: 0xffffff, alpha: 1 })
  }

  render(params: GraphEditorNodeRenderParams) {
    this.slots.render(params)
    this.view.title.visible = true
  }

  getSlotPointerTarget(
    localX: number,
    localY: number,
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number,
  ) {
    return this.slots.getPointerTarget(localX, localY, sideAssignments, getRenderedSlotCount)
  }

  beginSlotDrag(params: {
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
    return this.slots.beginDrag({
      ...params,
      nodeIndex: this.index,
    })
  }

  resolveLinkEndpoint(params: {
    nodes: GraphNodeTuple[]
    otherNodeIndex: number
    linkIndex: number
    role: LinkRole
    nodeX: number
    nodeY: number
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
    getNodeHeight: (index: number) => number
  }) {
    return this.slots.resolveLinkEndpoint({
      ...params,
      nodeIndex: this.index,
    })
  }

  resolveFixedEndpointAssignment(
    dragState: SlotDragState,
    link: GraphLinkTuple | null,
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>,
  ) {
    return this.slots.resolveFixedEndpointAssignment(dragState, link, sideAssignments)
  }

  findSlotDragTarget(params: {
    nodeX: number
    nodeY: number
    worldX: number
    worldY: number
    dragLinkIndex: number | null
    sideAssignments: Record<SlotSide, ConnectorAssignment[]>
    getRenderedSlotCount: (sideIndex: number, assignments: ConnectorAssignment[]) => number
  }) {
    return this.slots.findDragTarget({
      ...params,
      nodeIndex: this.index,
    })
  }

  containsExpandedBounds(worldX: number, worldY: number, nodeX: number, nodeY: number) {
    return this.slots.containsExpandedBounds(worldX, worldY, nodeX, nodeY)
  }

  selectSlotConnection(side: SlotSide, slotIndex: number, assignments: ConnectorAssignment[]) {
    return this.slots.cycleSelectedConnection(side, slotIndex, assignments)
  }

  intersects(rect: Rectangle, nodeX: number, nodeY: number) {
    return !(
      rect.x + rect.width < nodeX ||
      rect.x > nodeX + this.view.width ||
      rect.y + rect.height < nodeY ||
      rect.y > nodeY + this.view.height
    )
  }
}
