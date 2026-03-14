import { Rectangle } from 'pixi.js'
import type { GraphNodeTuple } from './model'
import { intersectsRect } from './nodePlacement'

export function getConnectedNodesForSelection(
  selectedNodes: Set<number>,
  getConnectedNodeSet: (nodeIndex: number) => Set<number>,
) {
  const connected = new Set<number>()
  for (const nodeIndex of selectedNodes) {
    for (const connectedIndex of getConnectedNodeSet(nodeIndex)) {
      connected.add(connectedIndex)
    }
  }
  return connected
}

export function getConnectedLinksForSelection(
  selectedNodes: Set<number>,
  getConnectedLinkSet: (nodeIndex: number) => Set<number>,
) {
  const connected = new Set<number>()
  for (const nodeIndex of selectedNodes) {
    for (const linkIndex of getConnectedLinkSet(nodeIndex)) {
      connected.add(linkIndex)
    }
  }
  return connected
}

export function getMarqueeSelection(params: {
  baseSelection: Set<number>
  rect: Rectangle
  nodes: GraphNodeTuple[]
  nodeIndexes?: number[]
  getNodeWidth: (index: number) => number
  getNodeHeight: (index: number) => number
}) {
  const { baseSelection, rect, nodes, nodeIndexes, getNodeWidth, getNodeHeight } = params
  const selection = new Set(baseSelection)

  const indexes = nodeIndexes ?? nodes.map((_, index) => index)

  for (const index of indexes) {
    const [, , , [x, y]] = nodes[index]
    const nodeRect = new Rectangle(x, y, getNodeWidth(index), getNodeHeight(index))
    if (intersectsRect(rect, nodeRect)) {
      selection.add(index)
    }
  }

  const selectionIndexes = [...selection]

  return {
    selection,
    lastSelected: selectionIndexes.length ? selectionIndexes[selectionIndexes.length - 1] : null,
  }
}
