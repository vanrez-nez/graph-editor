export type GraphLayoutAlgorithmId =
  | 'grid'
  | 'layered'
  | 'tree'
  | 'radial'
  | 'clustered'
  | 'force'

export interface GraphLayoutNode {
  index: number
  x: number
  y: number
  width: number
  height: number
}

export interface GraphLayoutLink {
  from: number
  to: number
}

export interface GraphLayoutInput {
  nodes: GraphLayoutNode[]
  links: GraphLayoutLink[]
  gapX: number
  gapY: number
  clusterGapX: number
  clusterGapY: number
}

export type GraphLayoutResult = Map<number, [number, number]>

export interface GraphLayoutAlgorithmDefinition {
  id: GraphLayoutAlgorithmId
  label: string
  description: string
  apply: (input: GraphLayoutInput) => GraphLayoutResult
}
