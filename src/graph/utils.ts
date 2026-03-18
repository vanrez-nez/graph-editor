import type { GraphLinkTuple } from './model'

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function snapValue(value: number, snap: number) {
  return Math.round(value / snap) * snap
}

export function parseColorValue(color: number | string) {
  return typeof color === 'number' ? color : parseInt(color.replace('#', ''), 16)
}

export function createSeededRandom(seed: number) {
  let value = seed >>> 0

  return function nextRandom() {
    value += 0x6d2b79f5
    let result = Math.imul(value ^ (value >>> 15), value | 1)
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61)
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296
  }
}

export function calculateDirectedNodeLevels<T>(
  nodeCount: number,
  edges: Iterable<T>,
  getEndpoints: (edge: T) => readonly [from: number, to: number],
) {
  const incomingCount = Array.from({ length: nodeCount }, () => 0)
  const outgoing = Array.from({ length: nodeCount }, () => [] as number[])

  for (const edge of edges) {
    const [from, to] = getEndpoints(edge)
    outgoing[from]?.push(to)
    incomingCount[to] += 1
  }

  const queue: number[] = []
  const levels = Array.from({ length: nodeCount }, () => 0)

  for (let index = 0; index < nodeCount; index += 1) {
    if (incomingCount[index] === 0) {
      queue.push(index)
    }
  }

  let cursor = 0
  while (cursor < queue.length) {
    const current = queue[cursor]
    cursor += 1

    for (const next of outgoing[current]) {
      levels[next] = Math.max(levels[next], levels[current] + 1)
      incomingCount[next] -= 1
      if (incomingCount[next] === 0) {
        queue.push(next)
      }
    }
  }

  let fallbackLevel = Math.max(0, ...levels)
  for (let index = 0; index < nodeCount; index += 1) {
    if (incomingCount[index] > 0 && levels[index] === 0) {
      fallbackLevel += 1
      levels[index] = fallbackLevel
    }
  }

  return levels
}

export function getLinkNodeSet(link: GraphLinkTuple | undefined) {
  const nodes = new Set<number>()
  if (!link) {
    return nodes
  }

  nodes.add(link[0])
  nodes.add(link[2])
  return nodes
}
