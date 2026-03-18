import { Rectangle } from 'pixi.js'
import { clamp } from './utils'

export interface ViewState {
  viewX: number
  viewY: number
  zoom: number
}

export interface ViewTarget extends ViewState {}

export interface ScreenSize {
  width: number
  height: number
}

export interface WorldPoint {
  x: number
  y: number
}

function createCenteredViewTarget(screen: ScreenSize): ViewTarget {
  return {
    viewX: screen.width / 2,
    viewY: screen.height / 2,
    zoom: 1,
  }
}

export function screenToWorld(view: ViewState, screenX: number, screenY: number): WorldPoint {
  return {
    x: (screenX - view.viewX) / view.zoom,
    y: (screenY - view.viewY) / view.zoom,
  }
}

export function worldToScreen(view: ViewState, worldX: number, worldY: number): WorldPoint {
  return {
    x: worldX * view.zoom + view.viewX,
    y: worldY * view.zoom + view.viewY,
  }
}

export function zoomViewAtPoint(params: {
  view: ViewState
  screenX: number
  screenY: number
  nextZoom: number
  minZoom: number
  maxZoom: number
}) {
  const { view, screenX, screenY, nextZoom, minZoom, maxZoom } = params
  const clampedZoom = clamp(nextZoom, minZoom, maxZoom)
  const worldBefore = screenToWorld(view, screenX, screenY)

  return {
    viewX: screenX - worldBefore.x * clampedZoom,
    viewY: screenY - worldBefore.y * clampedZoom,
    zoom: clampedZoom,
  } satisfies ViewTarget
}

export function getFitViewForNodes(params: {
  nodeIndexes: number[]
  nodes: Array<[string, string, string, [number, number]]>
  screen: ScreenSize
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
  minZoom: number
  maxZoom: number
  worldPadding: number
}) {
  const { nodeIndexes, nodes, screen, getNodeWidth, getNodeHeight, minZoom, maxZoom, worldPadding } = params

  if (!nodeIndexes.length) {
    return createCenteredViewTarget(screen)
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  nodeIndexes.forEach((index) => {
    const node = nodes[index]
    if (!node) {
      return
    }

    const [, , , [x, y]] = node
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + getNodeWidth(index))
    maxY = Math.max(maxY, y + getNodeHeight(index))
  })

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return createCenteredViewTarget(screen)
  }

  const worldWidth = Math.max(1, maxX - minX + worldPadding * 2)
  const worldHeight = Math.max(1, maxY - minY + worldPadding * 2)
  const zoomX = screen.width / worldWidth
  const zoomY = screen.height / worldHeight
  const zoom = clamp(Math.min(zoomX, zoomY), minZoom, maxZoom)
  const centerX = minX + (maxX - minX) / 2
  const centerY = minY + (maxY - minY) / 2

  return {
    viewX: screen.width / 2 - centerX * zoom,
    viewY: screen.height / 2 - centerY * zoom,
    zoom,
  } satisfies ViewTarget
}

export function getVisibleWorldBounds(view: ViewState, screen: ScreenSize) {
  return new Rectangle(
    (-view.viewX) / view.zoom,
    (-view.viewY) / view.zoom,
    screen.width / view.zoom,
    screen.height / view.zoom,
  )
}

export function getScreenRect(x1: number, y1: number, x2: number, y2: number) {
  return new Rectangle(
    Math.min(x1, x2),
    Math.min(y1, y2),
    Math.abs(x2 - x1),
    Math.abs(y2 - y1),
  )
}

export function getMarqueeWorldRect(params: {
  view: ViewState
  startX: number
  startY: number
  currentX: number
  currentY: number
}) {
  const { view, startX, startY, currentX, currentY } = params
  const start = screenToWorld(view, startX, startY)
  const end = screenToWorld(view, currentX, currentY)

  return new Rectangle(
    Math.min(start.x, end.x),
    Math.min(start.y, end.y),
    Math.abs(end.x - start.x),
    Math.abs(end.y - start.y),
  )
}
