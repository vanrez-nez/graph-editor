import { createSeededRandom } from '../utils'
import { finalizeLayout } from './shared'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutResult } from './types'

export const forceLayout: GraphLayoutAlgorithmDefinition = {
  id: 'force',
  label: 'Force',
  description: 'Uses spring forces and repulsion to spread the graph organically.',
  apply(input) {
    const positions = new Map<number, [number, number]>()
    const displacement = new Map<number, [number, number]>()
    const maxWidth = Math.max(...input.nodes.map((node) => node.width), 0)
    const maxHeight = Math.max(...input.nodes.map((node) => node.height), 0)
    const extent = Math.max(
      Math.sqrt(input.nodes.length) * (maxWidth + input.gapX),
      Math.sqrt(input.nodes.length) * (maxHeight + input.gapY),
      1,
    )
    const area = extent * extent
    const k = Math.sqrt(area / Math.max(input.nodes.length, 1))

    for (const node of input.nodes) {
      const random = createSeededRandom(node.index + 1)
      const jitterX = (random() - 0.5) * 24
      const jitterY = (random() - 0.5) * 24
      positions.set(node.index, [node.x + jitterX, node.y + jitterY])
      displacement.set(node.index, [0, 0])
    }

    let temperature = extent / 8

    for (let iteration = 0; iteration < 180; iteration += 1) {
      for (const node of input.nodes) {
        displacement.set(node.index, [0, 0])
      }

      for (let leftIndex = 0; leftIndex < input.nodes.length; leftIndex += 1) {
        const leftNode = input.nodes[leftIndex]
        const leftPosition = positions.get(leftNode.index)
        if (!leftPosition) {
          continue
        }

        for (let rightIndex = leftIndex + 1; rightIndex < input.nodes.length; rightIndex += 1) {
          const rightNode = input.nodes[rightIndex]
          const rightPosition = positions.get(rightNode.index)
          if (!rightPosition) {
            continue
          }

          let dx = leftPosition[0] - rightPosition[0]
          let dy = leftPosition[1] - rightPosition[1]
          let distance = Math.hypot(dx, dy)
          if (distance < 0.01) {
            distance = 0.01
            dx = 0.01
            dy = 0
          }

          const force = (k * k) / distance
          const offsetX = (dx / distance) * force
          const offsetY = (dy / distance) * force
          const leftDisplacement = displacement.get(leftNode.index) ?? [0, 0]
          const rightDisplacement = displacement.get(rightNode.index) ?? [0, 0]

          displacement.set(leftNode.index, [leftDisplacement[0] + offsetX, leftDisplacement[1] + offsetY])
          displacement.set(rightNode.index, [rightDisplacement[0] - offsetX, rightDisplacement[1] - offsetY])
        }
      }

      for (const { from, to } of input.links) {
        const fromPosition = positions.get(from)
        const toPosition = positions.get(to)
        if (!fromPosition || !toPosition) {
          continue
        }

        let dx = fromPosition[0] - toPosition[0]
        let dy = fromPosition[1] - toPosition[1]
        let distance = Math.hypot(dx, dy)
        if (distance < 0.01) {
          distance = 0.01
          dx = 0.01
          dy = 0
        }

        const force = (distance * distance) / k
        const offsetX = (dx / distance) * force
        const offsetY = (dy / distance) * force
        const fromDisplacement = displacement.get(from) ?? [0, 0]
        const toDisplacement = displacement.get(to) ?? [0, 0]

        displacement.set(from, [fromDisplacement[0] - offsetX, fromDisplacement[1] - offsetY])
        displacement.set(to, [toDisplacement[0] + offsetX, toDisplacement[1] + offsetY])
      }

      for (const node of input.nodes) {
        const current = positions.get(node.index)
        const delta = displacement.get(node.index)
        if (!current || !delta) {
          continue
        }

        const magnitude = Math.hypot(delta[0], delta[1]) || 1
        const limited = Math.min(magnitude, temperature)
        positions.set(node.index, [
          current[0] + (delta[0] / magnitude) * limited,
          current[1] + (delta[1] / magnitude) * limited,
        ])
      }

      temperature *= 0.96
    }

    return finalizeLayout(input, positions as GraphLayoutResult)
  },
}
