import { buildUndirectedAdjacency, finalizeLayout, getConnectedComponents, getNodeDegrees, packLocalLayouts, shortestPathDistances } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutInput, GraphLayoutResult } from './types'

function buildClusterSeeds(component: number[], adjacency: Array<Set<number>>, degrees: number[]) {
  const targetSeedCount = Math.min(4, Math.max(1, Math.round(Math.sqrt(component.length) / 1.5)))
  const seeds: number[] = []

  const sorted = [...component].sort((left, right) => {
    const degreeDelta = degrees[right] - degrees[left]
    if (degreeDelta !== 0) {
      return degreeDelta
    }
    return left - right
  })

  for (const nodeIndex of sorted) {
    if (seeds.length === 0) {
      seeds.push(nodeIndex)
      continue
    }

    const minDistance = Math.min(
      ...seeds.map((seedIndex) => shortestPathDistances(seedIndex, adjacency)[nodeIndex]),
    )
    if (minDistance >= 2 || seeds.length < targetSeedCount) {
      seeds.push(nodeIndex)
    }
    if (seeds.length >= targetSeedCount) {
      break
    }
  }

  return seeds.length ? seeds : [sorted[0]]
}

function layoutClusterMembers(
  input: GraphLayoutInput,
  members: number[],
  seedIndex: number,
  adjacency: Array<Set<number>>,
) {
  const distances = shortestPathDistances(seedIndex, adjacency)
  const levels = new Map<number, number[]>()
  for (const nodeIndex of members) {
    const distance = Number.isFinite(distances[nodeIndex]) ? distances[nodeIndex] : members.length
    const list = levels.get(distance) ?? []
    list.push(nodeIndex)
    levels.set(distance, list)
  }

  const result: GraphLayoutResult = new Map()
  const seedNode = input.nodes[seedIndex]
  result.set(seedIndex, [0, 0])
  const ringGap = Math.max(input.gapX, input.gapY) * 0.75
  const baseRadiusStep = Math.max(seedNode.width + input.gapX * 0.75, seedNode.height + input.gapY * 0.75)
  let previousRadius = 0
  let previousHalfSpan = getNodeHalfSpan(seedNode)

  for (const distance of [...levels.keys()].sort((left, right) => left - right)) {
    if (distance === 0) {
      continue
    }

    const ring = levels.get(distance) ?? []
    const step = (Math.PI * 2) / Math.max(ring.length, 1)
    ring.sort((left, right) => adjacency[right].size - adjacency[left].size || left - right)
    const ringHalfSpan = Math.max(...ring.map((nodeIndex) => getNodeHalfSpan(input.nodes[nodeIndex])), 0)
    const minRadiusFromPopulation = ring.length <= 1
      ? ringHalfSpan + ringGap
      : (ring.length * ((ringHalfSpan * 2) + ringGap)) / (Math.PI * 2)
    const minRadiusFromSpacing = previousRadius + previousHalfSpan + ringHalfSpan + ringGap
    const radius = Math.max(
      distance * baseRadiusStep,
      minRadiusFromPopulation,
      minRadiusFromSpacing,
    )

    ring.forEach((nodeIndex, order) => {
      const node = input.nodes[nodeIndex]
      const angle = -Math.PI / 2 + order * step
      result.set(nodeIndex, [
        Math.cos(angle) * radius + radius - node.width / 2,
        Math.sin(angle) * radius + radius - node.height / 2,
      ])
    })

    previousRadius = radius
    previousHalfSpan = ringHalfSpan
  }

  return result
}

function getNodeHalfSpan(node: GraphLayoutInput['nodes'][number]) {
  return Math.hypot(node.width / 2, node.height / 2)
}

function layoutComponentByClusters(input: GraphLayoutInput, component: number[]) {
  const componentSet = new Set(component)
  const componentLinks = input.links.filter(({ from, to }) => componentSet.has(from) && componentSet.has(to))
  const adjacency = buildUndirectedAdjacency(input.nodes.length, componentLinks)
  const degrees = getNodeDegrees(input.nodes.length, componentLinks)
  const seeds = buildClusterSeeds(component, adjacency, degrees)
  const distancesBySeed = new Map(seeds.map((seedIndex) => [seedIndex, shortestPathDistances(seedIndex, adjacency)]))
  const clusters = new Map<number, number[]>()

  for (const nodeIndex of component) {
    let bestSeed = seeds[0]
    let bestScore = Number.NEGATIVE_INFINITY

    for (const seedIndex of seeds) {
      const distances = distancesBySeed.get(seedIndex)
      const distance = distances?.[nodeIndex] ?? Number.POSITIVE_INFINITY
      const directConnection = adjacency[nodeIndex].has(seedIndex) ? 6 : 0
      const sharedNeighbors = [...adjacency[nodeIndex]].filter((neighbor) => adjacency[seedIndex].has(neighbor)).length
      const score = (nodeIndex === seedIndex ? 1000 : 0) + directConnection + sharedNeighbors * 2 - distance

      if (score > bestScore) {
        bestScore = score
        bestSeed = seedIndex
      }
    }

    const members = clusters.get(bestSeed) ?? []
    members.push(nodeIndex)
    clusters.set(bestSeed, members)
  }

  const locals = [...clusters.entries()]
    .sort((left, right) => right[1].length - left[1].length || left[0] - right[0])
    .map(([seedIndex, members]) => layoutClusterMembers(input, members, seedIndex, adjacency))

  return packLocalLayouts(input, locals, input.gapX * 1.5, input.gapY * 1.5)
}

export const clusteredLayout: GraphLayoutAlgorithmDefinition = {
  id: 'clustered',
  label: 'Clustered',
  description: 'Groups nodes by graph distance and connection density before packing the groups.',
  apply(input) {
    const components = getConnectedComponents(input.nodes.length, input.links)
    const locals = components.map((component) => layoutComponentByClusters(input, component))
    return finalizeLayout(input, packLocalLayouts(input, locals, input.clusterGapX, input.clusterGapY))
  },
}
