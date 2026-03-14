import { clusteredLayout } from './clustered'
import { forceLayout } from './force'
import { gridLayout } from './grid'
import { layeredLayout } from './layered'
import { radialLayout } from './radial'
import { treeLayout } from './tree'
import type { GraphLayoutAlgorithmDefinition, GraphLayoutAlgorithmId, GraphLayoutInput } from './types'

const layoutAlgorithms: GraphLayoutAlgorithmDefinition[] = [
  gridLayout,
  layeredLayout,
  treeLayout,
  radialLayout,
  clusteredLayout,
  forceLayout,
]

export const GRAPH_LAYOUT_ALGORITHMS = layoutAlgorithms

export function getGraphLayoutAlgorithm(id: GraphLayoutAlgorithmId) {
  return layoutAlgorithms.find((algorithm) => algorithm.id === id) ?? layoutAlgorithms[0]
}

export function runGraphLayoutAlgorithm(id: GraphLayoutAlgorithmId, input: GraphLayoutInput) {
  return getGraphLayoutAlgorithm(id).apply(input)
}

export type { GraphLayoutAlgorithmDefinition, GraphLayoutAlgorithmId } from './types'
