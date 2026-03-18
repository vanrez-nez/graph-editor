import type { ReadableGraphData, GraphNodeTuple, ReadableLinkTuple } from './model'
import {
  DEFAULT_RELATION_COLORS,
  createDefaultConnectorColors,
} from '../constants/colors'

export function createEmptyGraph(): ReadableGraphData {
  return {
    v: 1,
    rt: [],
    nd: [],
    ln: [],
    cfg: {
      snap: 24,
      snapOn: true,
      io: createDefaultConnectorColors(),
    },
  }
}

export function createSampleGraph(): ReadableGraphData {
  const relationTypes: ReadableGraphData['rt'] = [
    ['depends_on', DEFAULT_RELATION_COLORS[0]],
    ['feeds', DEFAULT_RELATION_COLORS[3]],
    ['blocks', DEFAULT_RELATION_COLORS[4]],
    ['contains', DEFAULT_RELATION_COLORS[5]],
  ]
  const relationLabels = relationTypes.map(([label]) => label)
  const nodes: GraphNodeTuple[] = []
  const links: ReadableLinkTuple[] = []
  const nodeCount = 20
  const cellWidth = 950
  const cellHeight = 600
  const columns = 10
  const rows = Math.ceil(nodeCount / columns)
  const startX = -Math.floor((columns * cellWidth) / 2)
  const startY = -Math.floor((rows * cellHeight) / 2)
  const jitterX = 180
  const jitterY = 110
  const random = createMulberry32(0x1d1e500)

  const slots = Array.from({ length: columns * rows }, (_, slotIndex) => slotIndex)
  shuffleInPlace(slots, random)

  for (let index = 0; index < nodeCount; index += 1) {
    const slotIndex = slots[index]
    const row = Math.floor(slotIndex / columns)
    const col = slotIndex % columns
    const baseX = startX + col * cellWidth
    const baseY = startY + row * cellHeight
    const offsetX = Math.round((random() * 2 - 1) * jitterX)
    const offsetY = Math.round((random() * 2 - 1) * jitterY)

    const num = index + 1
    nodes.push([
      `n_${num}`,
      `Entity ${num}`,
      `Synthetic performance sample node ${num}. Randomized placement without overlap for routing and drag stress tests.`,
      [baseX + offsetX, baseY + offsetY],
    ])
  }

  const sortedIndexes = nodes
    .map(([, , , [x, y]], index) => ({ index, x, y }))
    .sort((left, right) => (left.y - right.y) || (left.x - right.x))

  for (let sortedIndex = 0; sortedIndex < sortedIndexes.length; sortedIndex += 1) {
    const current = sortedIndexes[sortedIndex]
    const currentId = nodes[current.index][0]

    for (let step = 1; step <= 2; step += 1) {
      const next = sortedIndexes[sortedIndex + step]
      if (next) {
        links.push([currentId, relationLabels[step - 1], nodes[next.index][0]])
      }
    }

    const verticalCandidate = sortedIndexes[sortedIndex + columns]
    if (verticalCandidate) {
      links.push([currentId, relationLabels[2], nodes[verticalCandidate.index][0]])
    }

    if (sortedIndex % 3 === 0) {
      const randomTarget = sortedIndexes[Math.floor(random() * sortedIndexes.length)]
      if (randomTarget && randomTarget.index !== current.index) {
        links.push([currentId, relationLabels[3], nodes[randomTarget.index][0]])
      }
    }
  }

  return {
    v: 1,
    rt: relationTypes,
    nd: nodes,
    ln: links,
    cfg: {
      snap: 24,
      snapOn: true,
      io: createDefaultConnectorColors(),
    },
  }
}

function createMulberry32(seed: number) {
  let value = seed >>> 0

  return function nextRandom() {
    value += 0x6d2b79f5
    let result = Math.imul(value ^ (value >>> 15), value | 1)
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61)
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleInPlace<T>(values: T[], random: () => number) {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    const current = values[index]
    values[index] = values[swapIndex]
    values[swapIndex] = current
  }
}
