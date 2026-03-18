import type { GraphNodeTuple } from './model'
import { NODE_WIDTH } from './model'
import type { SlotSide } from './linkSlots'
import { clamp } from './utils'

export const ROUTE_PADDING = 16
const ROUTE_SEARCH_MARGIN = 180
const ROUTE_BEND_PENALTY = 56
const ROUTE_OUTER_GAP = 28
const ROUTE_STUB_LENGTH = 40
const ROUTE_GUIDE_PENALTY = 0.2
const FAST_ROUTE_NODE_THRESHOLD = 180
const FAST_ROUTE_EDGE_THRESHOLD = 700

const SIDE_VECTORS: Record<SlotSide, [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
}

export interface RoutePoint {
  x: number
  y: number
}

export interface RouteRect {
  x: number
  y: number
  width: number
  height: number
}

export interface RouteGuides {
  x: number[]
  y: number[]
}

export interface EdgeEndpoint extends RoutePoint {
  side: SlotSide
}

export function buildPreviewRouteSegments(source: EdgeEndpoint, target: EdgeEndpoint) {
  const stub = getAdaptiveStubLength(source, target)
  const lead = getPortLeadLength(stub)
  const points = buildFallbackRoutePoints(source, target, stub, lead)
  return pointsToSegments(compressRoutePoints(points))
}

export function routeEdgeSegments(params: {
  source: EdgeEndpoint
  target: EdgeEndpoint
  nodes: GraphNodeTuple[]
  linkCount: number
  getNodeHeight: (index: number) => number
}) {
  const { source, target, nodes, linkCount, getNodeHeight } = params
  const stub = getAdaptiveStubLength(source, target)
  const lead = getPortLeadLength(stub)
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

  const allObstacles = getRoutingObstacles(nodes, getNodeHeight, [])
  const obstacles = filterRoutingObstacles(allObstacles, sourceLead, targetLead)
  const guides = getRouteGuides(sourceLead, targetLead)
  const useFastRoute =
    obstacles.length >= FAST_ROUTE_NODE_THRESHOLD ||
    linkCount >= FAST_ROUTE_EDGE_THRESHOLD

  let rawPoints = buildRoutePoints(
    source,
    target,
    stub,
    lead,
    obstacles,
    guides,
    useFastRoute,
    sourceStub,
    targetStub,
    sourceLead,
    targetLead,
  )

  if (!isInteriorRouteClear(rawPoints, allObstacles)) {
    rawPoints = buildRoutePoints(
      source,
      target,
      stub,
      lead,
      allObstacles,
      guides,
      useFastRoute,
      sourceStub,
      targetStub,
      sourceLead,
      targetLead,
    )
  }

  return pointsToSegments(compressRoutePoints(rawPoints))
}

function getAdaptiveStubLength(source: EdgeEndpoint, target: EdgeEndpoint) {
  const deltaX = Math.abs(target.x - source.x)
  const deltaY = Math.abs(target.y - source.y)
  const sourceGap = source.side === 'left' || source.side === 'right' ? deltaX : deltaY
  const targetGap = target.side === 'left' || target.side === 'right' ? deltaX : deltaY
  const availableGap = Math.max(12, Math.min(sourceGap, targetGap))

  return clamp(Math.floor(availableGap / 2), 12, ROUTE_STUB_LENGTH)
}

function getPortLeadLength(stub: number) {
  return clamp(Math.floor(stub / 2), 10, 24)
}

function getRouteGuides(start: RoutePoint, end: RoutePoint): RouteGuides {
  const midpointX = start.x + (end.x - start.x) / 2
  const midpointY = start.y + (end.y - start.y) / 2

  return {
    x: uniqueNumbers([start.x, end.x, midpointX]).sort((left, right) => left - right),
    y: uniqueNumbers([start.y, end.y, midpointY]).sort((left, right) => left - right),
  }
}

function getRoutingObstacles(
  nodes: GraphNodeTuple[],
  getNodeHeight: (index: number) => number,
  excludePoints: RoutePoint[],
  padding = ROUTE_PADDING,
) {
  return nodes
    .map(([, , , [x, y]], index) => ({
      x: x - padding,
      y: y - padding,
      width: NODE_WIDTH + padding * 2,
      height: getNodeHeight(index) + padding * 2,
    }))
    .filter((rect) => !excludePoints.some((point) => pointInsideRectInclusive(point, rect)))
}

export function getRouteObstacles(params: {
  nodes: GraphNodeTuple[]
  getNodeHeight: (index: number) => number
  excludePoints: RoutePoint[]
  padding?: number
}) {
  return getRoutingObstacles(
    params.nodes,
    params.getNodeHeight,
    params.excludePoints,
    params.padding,
  )
}

export function areRouteSegmentsClear(
  segments: Array<[number, number, number, number]>,
  obstacles: RouteRect[],
) {
  return !segments.some(([x1, y1, x2, y2]) =>
    segmentHitsObstacle({ x: x1, y: y1 }, { x: x2, y: y2 }, obstacles),
  )
}

function filterRoutingObstacles(
  obstacles: RouteRect[],
  start: RoutePoint,
  end: RoutePoint,
) {
  const bounds = createBoundsFromPoints([start, end], ROUTE_SEARCH_MARGIN)
  return obstacles.filter((rect) => rectsIntersect(bounds, rect))
}

function buildRoutePoints(
  source: EdgeEndpoint,
  target: EdgeEndpoint,
  stub: number,
  lead: number,
  obstacles: RouteRect[],
  guides: RouteGuides,
  useFastRoute: boolean,
  sourceStub: RoutePoint,
  targetStub: RoutePoint,
  sourceLead: RoutePoint,
  targetLead: RoutePoint,
) {
  const path = useFastRoute ? null : findOrthogonalPath(sourceLead, targetLead, obstacles, guides)
  return path
    ? [
        { x: source.x, y: source.y },
        sourceStub,
        ...path,
        targetStub,
        { x: target.x, y: target.y },
      ]
    : buildSafeFallbackRoutePoints(source, target, stub, lead, obstacles, guides)
}

function buildFallbackRoutePoints(
  source: EdgeEndpoint,
  target: EdgeEndpoint,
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
  source: EdgeEndpoint,
  target: EdgeEndpoint,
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
    .filter((candidate) => isInteriorRouteClear(compressRoutePoints(candidate), obstacles))

  if (!validCandidates.length) {
    return buildEmergencyRoutePoints(source, target, stub, lead, bounds)
  }

  return validCandidates.reduce((best, candidate) =>
    getRouteScore(compressRoutePoints(candidate)) < getRouteScore(compressRoutePoints(best)) ? candidate : best,
  )
}

function buildEmergencyRoutePoints(
  source: EdgeEndpoint,
  target: EdgeEndpoint,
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

function pointInsideRectInclusive(point: RoutePoint, rect: RouteRect) {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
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

function isInteriorRouteClear(points: RoutePoint[], obstacles: RouteRect[]) {
  const segments = pointsToSegments(compressRoutePoints(points))
  const interiorSegments = segments.length > 4
    ? segments.slice(2, -2)
    : []

  return areRouteSegmentsClear(interiorSegments, obstacles)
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
