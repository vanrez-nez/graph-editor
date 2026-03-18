import { areRouteSegmentsClear, getRouteObstacles, ROUTE_PADDING } from '../edgeRouting'
import type { GraphNodeTuple } from '../model'

const OVERLAP_GAP = 7
const COORD_TOLERANCE = 3
const OVERLAP_ROUTE_PADDING = ROUTE_PADDING + OVERLAP_GAP

interface TrackedSegment {
  linkIndex: number
  segmentIndex: number
  x1: number; y1: number
  x2: number; y2: number
  orientation: 'h' | 'v'
}

interface CollisionGroup {
  orientation: 'h' | 'v'
  sharedCoord: number
  segments: TrackedSegment[]
}

interface OffsetPlan {
  linkIndex: number
  segmentIndex: number
  orientation: 'h' | 'v'
  originalCoord: number
  newCoord: number
}

type OverlapPhase = 'idle' | 'build' | 'detect' | 'offset' | 'writeback'

export interface OverlapState {
  phase: OverlapPhase
  registry: TrackedSegment[]
  collisions: CollisionGroup[]
  offsetPlans: OffsetPlan[]
  dirtyLinks: Set<number>
  hGroups: Map<number, TrackedSegment[]>
  vGroups: Map<number, TrackedSegment[]>
}

export function createInitialOverlapState(): OverlapState {
  return {
    phase: 'idle',
    registry: [],
    collisions: [],
    offsetPlans: [],
    dirtyLinks: new Set(),
    hGroups: new Map(),
    vGroups: new Map(),
  }
}

export function buildSegmentRegistry(
  edgeViews: Map<number, { segments: Array<[number, number, number, number]> }>,
): TrackedSegment[] {
  const registry: TrackedSegment[] = []

  for (const [linkIndex, view] of edgeViews) {
    const segs = view.segments
    const count = segs.length

    // Protect the full endpoint escape corridor on both sides.
    // A route typically leaves a node via anchor -> stub -> lead, and the same on entry.
    // Offsetting segments adjacent to that corridor can still pull the visible route back
    // behind the node, so only allow overlap spreading in the true middle of the path.
    if (count <= 6) continue

    for (let i = 0; i < count; i++) {
      if (i <= 2 || i >= count - 3) continue

      const [x1, y1, x2, y2] = segs[i]

      if (y1 === y2 && x1 !== x2) {
        registry.push({ linkIndex, segmentIndex: i, x1, y1, x2, y2, orientation: 'h' })
      } else if (x1 === x2 && y1 !== y2) {
        registry.push({ linkIndex, segmentIndex: i, x1, y1, x2, y2, orientation: 'v' })
      }
    }
  }

  return registry
}

export function groupByCoordinate(
  registry: TrackedSegment[],
  tolerance: number,
): { hGroups: Map<number, TrackedSegment[]>; vGroups: Map<number, TrackedSegment[]> } {
  const hGroups = new Map<number, TrackedSegment[]>()
  const vGroups = new Map<number, TrackedSegment[]>()

  // Sort-and-merge proximity clustering instead of fixed-bucket quantization.
  // This avoids boundary effects where coordinates 1px apart land in different buckets.

  const hSegs = registry.filter((s) => s.orientation === 'h')
  const vSegs = registry.filter((s) => s.orientation === 'v')

  clusterByProximity(hSegs, (s) => s.y1, tolerance, hGroups)
  clusterByProximity(vSegs, (s) => s.x1, tolerance, vGroups)

  return { hGroups, vGroups }
}

function clusterByProximity(
  segments: TrackedSegment[],
  getCoord: (s: TrackedSegment) => number,
  tolerance: number,
  out: Map<number, TrackedSegment[]>,
) {
  if (segments.length === 0) return

  const sorted = [...segments].sort((a, b) => getCoord(a) - getCoord(b))

  let clusterStart = 0
  let clusterCoordSum = getCoord(sorted[0])
  let clusterCount = 1

  for (let i = 1; i <= sorted.length; i++) {
    const gap = i < sorted.length
      ? getCoord(sorted[i]) - getCoord(sorted[i - 1])
      : Infinity

    if (gap > tolerance) {
      // Flush current cluster
      const representativeCoord = Math.round(clusterCoordSum / clusterCount)
      const cluster = sorted.slice(clusterStart, i)
      let existing = out.get(representativeCoord)
      if (!existing) {
        existing = []
        out.set(representativeCoord, existing)
      }
      for (const seg of cluster) existing.push(seg)

      // Start new cluster
      if (i < sorted.length) {
        clusterStart = i
        clusterCoordSum = getCoord(sorted[i])
        clusterCount = 1
      }
    } else {
      clusterCoordSum += getCoord(sorted[i])
      clusterCount += 1
    }
  }
}

export function detectCollisions(
  hGroups: Map<number, TrackedSegment[]>,
  vGroups: Map<number, TrackedSegment[]>,
): CollisionGroup[] {
  const collisions: CollisionGroup[] = []

  detectForOrientation(hGroups, 'h', collisions)
  detectForOrientation(vGroups, 'v', collisions)

  return collisions
}

function detectForOrientation(
  groups: Map<number, TrackedSegment[]>,
  orientation: 'h' | 'v',
  out: CollisionGroup[],
) {
  for (const [sharedCoord, segments] of groups) {
    if (segments.length < 2) continue

    const normalized = segments.map((seg) => {
      if (orientation === 'h') {
        const start = Math.min(seg.x1, seg.x2)
        const end = Math.max(seg.x1, seg.x2)
        return { seg, start, end }
      } else {
        const start = Math.min(seg.y1, seg.y2)
        const end = Math.max(seg.y1, seg.y2)
        return { seg, start, end }
      }
    })

    normalized.sort((a, b) => a.start - b.start || a.end - b.end)

    // Sweep-line: find clusters of overlapping ranges
    let groupStart = 0
    let runningMaxEnd = normalized[0].end

    for (let i = 1; i <= normalized.length; i++) {
      const overlaps = i < normalized.length && normalized[i].start < runningMaxEnd

      if (!overlaps) {
        const cluster = normalized.slice(groupStart, i)
        const uniqueLinks = new Set(cluster.map((c) => c.seg.linkIndex))

        if (cluster.length >= 2 && uniqueLinks.size >= 2) {
          out.push({
            orientation,
            sharedCoord,
            segments: cluster.map((c) => c.seg),
          })
        }

        groupStart = i
        if (i < normalized.length) {
          runningMaxEnd = normalized[i].end
        }
      } else {
        runningMaxEnd = Math.max(runningMaxEnd, normalized[i].end)
      }
    }
  }
}

export function computeOffsetPlans(
  collisions: CollisionGroup[],
  gap: number = OVERLAP_GAP,
): OffsetPlan[] {
  const plans: OffsetPlan[] = []
  const occupied = new Set<string>()

  for (const group of collisions) {
    const sorted = [...group.segments].sort((a, b) => a.linkIndex - b.linkIndex || a.segmentIndex - b.segmentIndex)
    const n = sorted.length

    for (let i = 0; i < n; i++) {
      const seg = sorted[i]
      let newCoord = Math.round(group.sharedCoord + (i - (n - 1) / 2) * gap)

      const rangeMin = group.orientation === 'h'
        ? Math.min(seg.x1, seg.x2)
        : Math.min(seg.y1, seg.y2)
      const rangeMax = group.orientation === 'h'
        ? Math.max(seg.x1, seg.x2)
        : Math.max(seg.y1, seg.y2)

      let occupiedKey = `${group.orientation}:${newCoord}:${rangeMin}-${rangeMax}`
      let nudge = 0
      while (occupied.has(occupiedKey)) {
        nudge += 1
        newCoord += nudge % 2 === 1 ? nudge * gap : -nudge * gap
        occupiedKey = `${group.orientation}:${newCoord}:${rangeMin}-${rangeMax}`
      }
      occupied.add(occupiedKey)

      const originalCoord = group.orientation === 'h' ? seg.y1 : seg.x1
      if (newCoord !== originalCoord) {
        plans.push({
          linkIndex: seg.linkIndex,
          segmentIndex: seg.segmentIndex,
          orientation: group.orientation,
          originalCoord,
          newCoord,
        })
      }
    }
  }

  return plans
}

export function applyOffsetPlans(
  segments: Array<[number, number, number, number]>,
  plans: OffsetPlan[],
  safety?: {
    nodes: GraphNodeTuple[]
    getNodeHeight: (index: number) => number
  },
): Array<[number, number, number, number]> {
  let result: Array<[number, number, number, number]> = segments.map(
    (s) => [s[0], s[1], s[2], s[3]] as [number, number, number, number],
  )

  const sortedPlans = [...plans].sort((a, b) => a.segmentIndex - b.segmentIndex)

  for (const plan of sortedPlans) {
    const candidate = applySingleOffsetPlan(result, plan)
    if (!candidate) {
      continue
    }
    if (safety && !isOffsetRouteSafe(candidate, safety.nodes, safety.getNodeHeight)) {
      continue
    }
    result = candidate
  }

  return result
}

function applySingleOffsetPlan(
  segments: Array<[number, number, number, number]>,
  plan: OffsetPlan,
) {
  const result: Array<[number, number, number, number]> = segments.map(
    (segment) => [segment[0], segment[1], segment[2], segment[3]] as [number, number, number, number],
  )
  const i = plan.segmentIndex
  if (i < 0 || i >= result.length) {
    return null
  }

  if (plan.orientation === 'h') {
    result[i][1] = plan.newCoord
    result[i][3] = plan.newCoord

    if (i > 0) {
      result[i - 1][3] = plan.newCoord
    }
    if (i < result.length - 1) {
      result[i + 1][1] = plan.newCoord
    }
  } else {
    result[i][0] = plan.newCoord
    result[i][2] = plan.newCoord

    if (i > 0) {
      result[i - 1][2] = plan.newCoord
    }
    if (i < result.length - 1) {
      result[i + 1][0] = plan.newCoord
    }
  }

  return result
}

function isOffsetRouteSafe(
  segments: Array<[number, number, number, number]>,
  nodes: GraphNodeTuple[],
  getNodeHeight: (index: number) => number,
) {
  const obstacles = getRouteObstacles({
    nodes,
    getNodeHeight,
    excludePoints: [],
    padding: OVERLAP_ROUTE_PADDING,
  })

  const interiorSegments = segments.length > 2
    ? segments.slice(1, -1)
    : []

  return areRouteSegmentsClear(interiorSegments, obstacles)
}
