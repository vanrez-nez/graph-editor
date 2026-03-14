import {
  Container,
  FederatedPointerEvent,
  Graphics,
  Rectangle,
  Text,
  TextStyle,
} from 'pixi.js'
import { debounce } from '../utils'
import { NODE_HEIGHT, NODE_WIDTH } from './model'
import type { ConnectorAssignment, SlotSide } from './linkSlots'

export interface NodeView {
  container: Container
  frame: Graphics
  slotLayer: Container
  content: Container
  contentMask: Graphics
  title: Text
  width: number
  height: number
  slotsActive: boolean
}

export interface EdgeView {
  graphics: Graphics
  bounds: Rectangle
  segments: Array<[number, number, number, number]>
}

export interface CreateNodeViewParams {
  index: number
  title: string
  x: number
  y: number
  titleStyle: TextStyle
  onPointerDown: (event: FederatedPointerEvent, localX: number, localY: number) => void
  onContextMenu: (event: FederatedPointerEvent, localX: number, localY: number) => void
  onPointerEnter: () => void
  onPointerMove: (event: FederatedPointerEvent, localX: number, localY: number) => void
  onPointerLeave: () => void
  onDoubleTap: (event: FederatedPointerEvent) => void
}

export interface CreateEdgeViewParams {
  index: number
  onHoverStart: () => void
  onHoverEnd: () => void
  onPointerDown: (event: FederatedPointerEvent) => void
  onDoubleTap: (event: FederatedPointerEvent) => void
}

export function createNodeView(params: CreateNodeViewParams): NodeView {
  const {
    title,
    x,
    y,
    titleStyle,
    onPointerDown,
    onContextMenu,
    onPointerEnter,
    onPointerMove,
    onPointerLeave,
    onDoubleTap,
  } = params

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
  const titleView = new Text({
    text: title,
    style: titleStyle,
  })
  titleView.position.set(12, 10)
  titleView.eventMode = 'none'

  container.addChild(frame)
  content.addChild(titleView)
  content.mask = contentMask
  container.addChild(contentMask)
  container.addChild(content)
  container.addChild(slotLayer)

  container.on('pointerdown', (event: FederatedPointerEvent) => {
    event.stopPropagation()
    const local = container.toLocal(event.global)
    if (event.button === 2) {
      onContextMenu(event, local.x, local.y)
      return
    }
    onPointerDown(event, local.x, local.y)
  })
  container.on('pointerenter', onPointerEnter)
  container.on('pointermove', (event: FederatedPointerEvent) => {
    const local = container.toLocal(event.global)
    onPointerMove(event, local.x, local.y)
  })
  container.on('pointerleave', onPointerLeave)
  container.on('pointertap', (event: FederatedPointerEvent) => {
    if (event.detail < 2) {
      return
    }

    event.stopPropagation()
    onDoubleTap(event)
  })

  return {
    container,
    frame,
    slotLayer,
    content,
    contentMask,
    title: titleView,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    slotsActive: false,
  }
}

export function createEdgeView(params: CreateEdgeViewParams): EdgeView {
  const { index, onHoverStart, onHoverEnd, onPointerDown, onDoubleTap } = params
  const graphics = new Graphics()
  graphics.eventMode = 'static'
  graphics.cursor = 'pointer'
  const debouncedHover = debounce(() => onHoverStart(), 100)

  graphics.on('pointerover', () => {
    debouncedHover()
  })
  graphics.on('pointerout', () => {
    debouncedHover.cancel()
    onHoverEnd()
  })
  graphics.on('pointerdown', (event: FederatedPointerEvent) => {
    onPointerDown(event)
  })
  graphics.on('pointertap', (event: FederatedPointerEvent) => {
    if (event.detail < 2) {
      return
    }

    event.stopPropagation()
    onDoubleTap(event)
  })

  void index

  return {
    graphics,
    bounds: new Rectangle(),
    segments: [],
  }
}

export function clearSlotLayer(view: NodeView) {
  for (const child of view.slotLayer.removeChildren()) {
    child.destroy({ children: true })
  }
}

export function destroyNodeView(view: NodeView) {
  view.container.destroy({ children: true })
}

export function destroyEdgeView(view: EdgeView) {
  view.graphics.destroy()
}

export interface SlotHitAreaParams {
  pointX: number
  pointY: number
  hitSize: number
  slotAssignments: ConnectorAssignment[]
  onPointerDown: (event: FederatedPointerEvent) => void
  onPointerOver: () => void
  onPointerOut: () => void
  onPointerTap: (event: FederatedPointerEvent) => void
}

export function createSlotHitArea(params: SlotHitAreaParams) {
  const { pointX, pointY, hitSize, slotAssignments, onPointerDown, onPointerOver, onPointerOut, onPointerTap } = params
  const hit = new Graphics()
  hit.eventMode = 'static'
  hit.cursor = slotAssignments.length > 1 ? 'pointer' : 'crosshair'
  hit.rect(
    pointX - hitSize / 2,
    pointY - hitSize / 2,
    hitSize,
    hitSize,
  ).fill({ color: 0xffffff, alpha: 0.001 })
  hit.on('pointerdown', (event: FederatedPointerEvent) => {
    event.stopPropagation()
    onPointerDown(event)
  })
  hit.on('pointerover', onPointerOver)
  hit.on('pointerout', onPointerOut)
  hit.on('pointertap', (event: FederatedPointerEvent) => {
    event.stopPropagation()
    onPointerTap(event)
  })

  return hit
}
