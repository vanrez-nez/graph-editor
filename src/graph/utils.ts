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

export function getLinkNodeSet(link: GraphLinkTuple | undefined) {
  const nodes = new Set<number>()
  if (!link) {
    return nodes
  }

  nodes.add(link[0])
  nodes.add(link[2])
  return nodes
}
