import {
  deserializeLinkEndpoints,
  normalizeLinkEndpointTuple,
  serializeLinkEndpoints,
  type LinkEndpointPreferences,
  type LinkEndpointPointTuple,
  type LinkEndpointTuple,
} from './linkSlots'
import {
  DEFAULT_CONNECTOR_COLORS,
  DEFAULT_RELATION_COLORS,
  createDefaultConnectorColors,
} from '../constants/colors'
import { isLegacyDefaultSlotConfig, resolveSlotConfig, type SlotConfig } from './slotGeometry'
import { snapWorldPoint, snapWorldValue } from './grid'
import { calculateDirectedNodeLevels } from './utils'

export const NODE_WIDTH = 440
export const NODE_HEIGHT = 120
export const NODE_MAX_HEIGHT = 200

export type GraphNodeTuple = [id: string, title: string, description: string, pos: [x: number, y: number]]
export type GraphLinkTuple = [from: number, rel: number, to: number, endpoints?: LinkEndpointTuple | null]
export type ReadableLinkTuple = [from: string, rel: string, to: string, endpoints?: LinkEndpointTuple | null]
export type GraphRelationTuple = [label: string, color: string]

export class GraphNode {
  readonly index: number
  readonly originalId: string
  readonly originalTitle: string
  readonly originalDescription: string
  readonly originalPosition: [number, number]

  id: string
  title: string
  description: string
  position: [number, number]

  constructor(index: number, tuple: GraphNodeTuple) {
    this.index = index
    this.originalId = tuple[0]
    this.originalTitle = tuple[1]
    this.originalDescription = tuple[2]
    this.originalPosition = [...tuple[3]]
    this.id = tuple[0]
    this.title = tuple[1]
    this.description = tuple[2]
    this.position = [...tuple[3]]
  }

  clone() {
    const clone = new GraphNode(this.index, this.toTuple())
    clone.position = [...this.position]
    return clone
  }

  setPosition(x: number, y: number) {
    this.position = [x, y]
  }

  patch(patch: NodePatch) {
    if (patch.id !== undefined) {
      this.id = patch.id
    }
    if (patch.title !== undefined) {
      this.title = patch.title
    }
    if (patch.description !== undefined) {
      this.description = patch.description
    }
  }

  hasContentChanges() {
    return (
      this.id !== this.originalId ||
      this.title !== this.originalTitle ||
      this.description !== this.originalDescription
    )
  }

  applyContentToStore(store: GraphStore) {
    if (!this.hasContentChanges()) {
      return false
    }

    store.updateNode(this.index, {
      id: this.id,
      title: this.title,
      description: this.description,
    })
    return true
  }

  toTuple(): GraphNodeTuple {
    return [this.id, this.title, this.description, [...this.position]]
  }
}

export class GraphLink {
  readonly index: number
  readonly original: GraphLinkTuple

  from: number
  rel: number
  to: number
  endpoints: LinkEndpointPreferences

  constructor(index: number, tuple: GraphLinkTuple) {
    this.index = index
    this.original = tuple[3]
      ? [tuple[0], tuple[1], tuple[2], cloneLinkEndpointTuple(tuple[3])]
      : [tuple[0], tuple[1], tuple[2]]
    this.from = tuple[0]
    this.rel = tuple[1]
    this.to = tuple[2]
    this.endpoints = deserializeLinkEndpoints(tuple[3])
  }

  clone() {
    return new GraphLink(this.index, this.toTuple())
  }

  toTuple(): GraphLinkTuple {
    const serialized = serializeLinkEndpoints(this.endpoints)
    return serialized
      ? [this.from, this.rel, this.to, serialized]
      : [this.from, this.rel, this.to]
  }
}

export interface GraphConfig {
  name?: string
  desc?: string
  snap?: number
  snapOn?: boolean
  sl?: [top: number, right: number, bottom: number, left: number]
  io?: [input: string, output: string]
}

export interface GraphData {
  v: number
  rt: GraphRelationTuple[]
  nd: GraphNodeTuple[]
  ln: GraphLinkTuple[]
  cfg?: GraphConfig
}

export interface ReadableGraphData {
  v: number
  rt: GraphRelationTuple[]
  nd: GraphNodeTuple[]
  ln: ReadableLinkTuple[]
  cfg?: GraphConfig
}

export interface NodePatch {
  id?: string
  title?: string
  description?: string
}

interface NormalizeGraphDataOptions {
  warnings?: string[]
}

type ParsedGraphNodeTuple = [
  id: string,
  title: string,
  description: string,
  pos?: [x: number, y: number] | null,
]

export function normalizeGraphData(input: unknown, options: NormalizeGraphDataOptions = {}): GraphData {
  if (!isRecord(input)) {
    throw new Error('Graph JSON must be an object.')
  }

  const v = typeof input.v === 'number' ? input.v : 1
  const rt = normalizeRelationTypes(input.rt)
  const cfg = normalizeConfig(input.cfg)
  const parsedNodes = normalizeNodes(input.nd)

  const nodeIdToIndex = new Map<string, number>()
  for (let i = 0; i < parsedNodes.length; i++) {
    nodeIdToIndex.set(parsedNodes[i][0], i)
  }

  const relLabelToIndex = new Map<string, number>()
  for (let i = 0; i < rt.length; i++) {
    relLabelToIndex.set(rt[i][0], i)
  }

  const rawLinks = normalizeLinks(input.ln, parsedNodes.length, rt.length, nodeIdToIndex, relLabelToIndex)
  const { links: ln, removedCount } = removeSlotReusingLinks(rawLinks)
  const nd = normalizeNodePositions(applyAutoLayout(parsedNodes, ln), cfg)

  if (removedCount > 0) {
    options.warnings?.push(`${removedCount} Connections reusing the same slot were detected and removed`)
  }

  const seenIds = new Set<string>()
  for (const [id] of nd) {
    if (seenIds.has(id)) {
      throw new Error(`Duplicate node id "${id}".`)
    }
    seenIds.add(id)
  }

  return { v, rt, nd, ln, cfg }
}

export class GraphStore {
  data: GraphData
  outgoing: number[][] = []
  incoming: number[][] = []

  constructor(data: GraphData | ReadableGraphData) {
    this.data = normalizeGraphData(data)
    this.rebuildAdjacency()
  }

  get nodes() {
    return this.data.nd
  }

  get links() {
    return this.data.ln
  }

  get relationTypes() {
    return this.data.rt
  }

  get snapSize() {
    return this.data.cfg?.snap ?? 24
  }

  get snapEnabled() {
    return this.data.cfg?.snapOn ?? true
  }

  get slotConfig() {
    return this.getSlotConfigForHeight(NODE_HEIGHT)
  }

  getSlotConfigForHeight(nodeHeight: number) {
    return resolveSlotConfig(this.data.cfg?.sl, NODE_WIDTH, nodeHeight)
  }

  get name(): string { return this.data.cfg?.name ?? '' }
  set name(v: string) { this.data.cfg = { ...(this.data.cfg ?? {}), name: v } }

  get description(): string { return this.data.cfg?.desc ?? '' }
  set description(v: string) { this.data.cfg = { ...(this.data.cfg ?? {}), desc: v } }

  get inputConnectorColor() {
    return this.data.cfg?.io?.[0] ?? DEFAULT_CONNECTOR_COLORS[0]
  }

  get outputConnectorColor() {
    return this.data.cfg?.io?.[1] ?? DEFAULT_CONNECTOR_COLORS[1]
  }

  load(data: GraphData | ReadableGraphData) {
    this.data = normalizeGraphData(data)
    this.rebuildAdjacency()
  }

  getRelationLabel(index: number) {
    return this.relationTypes[index]?.[0] ?? ''
  }

  getRelationColor(index: number) {
    return this.relationTypes[index]?.[1] ?? DEFAULT_RELATION_COLORS[index % DEFAULT_RELATION_COLORS.length]
  }

  updateNode(index: number, patch: NodePatch) {
    const node = this.nodes[index]
    if (!node) {
      return
    }
    if (patch.id !== undefined) {
      node[0] = patch.id
    }
    if (patch.title !== undefined) {
      node[1] = patch.title
    }
    if (patch.description !== undefined) {
      node[2] = patch.description
    }
  }

  hasNodeId(id: string, excludeIndex?: number): boolean {
    return this.nodes.some((node, i) => i !== excludeIndex && node[0] === id)
  }

  moveNode(index: number, x: number, y: number) {
    const node = this.nodes[index]
    if (!node) {
      return
    }
    node[3] = this.resolveNodePosition(x, y)
  }

  addNode(id: string, title: string, description: string, x: number, y: number) {
    const [resolvedX, resolvedY] = this.resolveNodePosition(x, y)
    this.nodes.push([id, title, description, [resolvedX, resolvedY]])
    return this.nodes.length - 1
  }

  setSnap(enabled: boolean, size: number) {
    const nextSize = Number.isFinite(size) ? Math.max(1, Math.round(size)) : 24
    this.data.cfg = {
      ...(this.data.cfg ?? {}),
      snap: nextSize,
      snapOn: enabled,
    }
  }

  resolveNodePosition(x: number, y: number): [number, number] {
    return snapWorldPoint(x, y, {
      enabled: this.snapEnabled,
      size: this.snapSize,
    })
  }

  resolveNodeCoordinate(value: number) {
    return snapWorldValue(value, {
      enabled: this.snapEnabled,
      size: this.snapSize,
    })
  }

  isRelationInUse(index: number): boolean {
    return this.links.some(([, rel]) => rel === index)
  }

  renameRelationType(index: number, newLabel: string) {
    const normalized = newLabel.trim()
    if (!normalized) throw new Error('Relation label cannot be empty.')
    const duplicate = this.relationTypes.findIndex(([l], i) => i !== index && l === normalized)
    if (duplicate >= 0) throw new Error(`Relation type "${normalized}" already exists.`)
    this.relationTypes[index][0] = normalized
  }

  setRelationColor(index: number, color: string) {
    this.relationTypes[index][1] = color
  }

  removeRelationType(index: number) {
    if (this.isRelationInUse(index)) {
      throw new Error('Cannot remove a relation type that is in use.')
    }
    this.relationTypes.splice(index, 1)
    for (const link of this.links) {
      if (link[1] > index) link[1]--
    }
  }

  ensureRelationType(label: string) {
    const normalized = label.trim()
    if (!normalized) {
      throw new Error('Relation type cannot be empty.')
    }

    const existing = this.relationTypes.findIndex(([value]) => value === normalized)
    if (existing >= 0) {
      return existing
    }

    const color = DEFAULT_RELATION_COLORS[this.relationTypes.length % DEFAULT_RELATION_COLORS.length]
    this.relationTypes.push([normalized, color])
    return this.relationTypes.length - 1
  }

  addLink(from: number, rel: number, to: number, endpoints?: LinkEndpointPreferences) {
    if (!this.nodes[from] || !this.nodes[to]) {
      throw new Error('Link node index is out of bounds.')
    }
    if (!this.relationTypes[rel]) {
      throw new Error('Link relation index is out of bounds.')
    }

    const serializedEndpoints = endpoints ? serializeLinkEndpoints(endpoints) : undefined
    const nextLink = serializedEndpoints ? [from, rel, to, serializedEndpoints] as GraphLinkTuple : [from, rel, to] as GraphLinkTuple
    if (hasSlotReuseConflict(nextLink, this.links)) {
      throw new Error('Connection slot is already in use.')
    }
    const duplicate = this.links.findIndex(
      ([currentFrom, currentRel, currentTo, currentEndpoints]) =>
        currentFrom === from && currentRel === rel && currentTo === to,
    )
    const exactDuplicate = duplicate >= 0
      ? this.links.findIndex(
          ([currentFrom, currentRel, currentTo, currentEndpoints]) =>
            currentFrom === from &&
            currentRel === rel &&
            currentTo === to &&
            JSON.stringify(currentEndpoints ?? null) === JSON.stringify(serializedEndpoints ?? null),
        )
      : -1
    if (exactDuplicate >= 0) {
      return exactDuplicate
    }

    this.links.push(nextLink)
    this.rebuildAdjacency()
    return this.links.length - 1
  }

  removeLink(index: number) {
    if (index < 0 || index >= this.links.length) {
      return
    }
    this.links.splice(index, 1)
    this.rebuildAdjacency()
  }

  updateLink(index: number, from: number, rel: number, to: number, endpoints?: LinkEndpointPreferences) {
    if (index < 0 || index >= this.links.length) return
    if (!this.nodes[from] || !this.nodes[to]) return
    if (!this.relationTypes[rel]) return
    const serializedEndpoints = endpoints
      ? serializeLinkEndpoints(endpoints)
      : this.links[index][3] ?? undefined
    const nextLink = serializedEndpoints ? [from, rel, to, serializedEndpoints] as GraphLinkTuple : [from, rel, to] as GraphLinkTuple
    if (hasSlotReuseConflict(nextLink, this.links, index)) {
      throw new Error('Connection slot is already in use.')
    }
    this.links[index] = nextLink
    this.rebuildAdjacency()
  }

  getLinkEndpoints(index: number) {
    const link = this.links[index]
    if (!link) {
      return { source: null, target: null }
    }
    return deserializeLinkEndpoints(link[3])
  }

  setLinkEndpoints(index: number, endpoints: LinkEndpointPreferences) {
    const link = this.links[index]
    if (!link) {
      return
    }

    const serializedEndpoints = serializeLinkEndpoints(endpoints)
    const nextLink = serializedEndpoints
      ? [link[0], link[1], link[2], serializedEndpoints] as GraphLinkTuple
      : [link[0], link[1], link[2]] as GraphLinkTuple
    if (hasSlotReuseConflict(nextLink, this.links, index)) {
      throw new Error('Connection slot is already in use.')
    }
    this.links[index] = nextLink
    this.rebuildAdjacency()
  }

  removeNode(index: number) {
    if (index < 0 || index >= this.nodes.length) {
      return
    }
    for (let i = this.links.length - 1; i >= 0; i--) {
      if (this.links[i][0] === index || this.links[i][2] === index) {
        this.links.splice(i, 1)
      }
    }
    this.nodes.splice(index, 1)
    for (const link of this.links) {
      if (link[0] > index) link[0]--
      if (link[2] > index) link[2]--
    }
    this.rebuildAdjacency()
  }

  removeNodes(indexes: Iterable<number>) {
    const normalized = Array.from(
      new Set(
        [...indexes].filter((index) => index >= 0 && index < this.nodes.length),
      ),
    ).sort((left, right) => left - right)

    if (normalized.length === 0) {
      return
    }

    if (normalized.length === 1) {
      this.removeNode(normalized[0]!)
      return
    }

    const removed = new Set(normalized)
    const remap = new Array<number>(this.nodes.length).fill(-1)
    const nextNodes: GraphNodeTuple[] = []

    for (let index = 0; index < this.nodes.length; index += 1) {
      if (removed.has(index)) {
        continue
      }

      remap[index] = nextNodes.length
      nextNodes.push(this.nodes[index]!)
    }

    const nextLinks: GraphLinkTuple[] = []
    for (const [from, rel, to, endpoints] of this.links) {
      if (removed.has(from) || removed.has(to)) {
        continue
      }

      const mappedFrom = remap[from]
      const mappedTo = remap[to]
      if (mappedFrom < 0 || mappedTo < 0) {
        continue
      }

      nextLinks.push(
        endpoints
          ? [mappedFrom, rel, mappedTo, endpoints]
          : [mappedFrom, rel, mappedTo],
      )
    }

    this.data.nd = nextNodes
    this.data.ln = nextLinks
    this.rebuildAdjacency()
  }

  restoreData(data: GraphData) {
    this.data = data
    this.rebuildAdjacency()
  }

  getConnectedNodeSet(index: number | null) {
    const connected = new Set<number>()
    if (index === null) {
      return connected
    }
    connected.add(index)

    for (const linkIndex of this.outgoing[index] ?? []) {
      connected.add(this.links[linkIndex][2])
    }
    for (const linkIndex of this.incoming[index] ?? []) {
      connected.add(this.links[linkIndex][0])
    }

    return connected
  }

  getConnectedLinkSet(index: number | null) {
    const connected = new Set<number>()
    if (index === null) {
      return connected
    }
    for (const linkIndex of this.outgoing[index] ?? []) {
      connected.add(linkIndex)
    }
    for (const linkIndex of this.incoming[index] ?? []) {
      connected.add(linkIndex)
    }
    return connected
  }

  cloneData(): ReadableGraphData {
    return {
      v: this.data.v,
      rt: this.data.rt.map(([label, color]) => [label, color]),
      nd: this.data.nd.map(([id, title, description, [x, y]]) => [id, title, description, [x, y]]),
      ln: this.data.ln.map(([from, rel, to, endpoints]) => (
        endpoints
          ? [this.data.nd[from][0], this.data.rt[rel][0], this.data.nd[to][0], cloneLinkEndpointTuple(endpoints)]
          : [this.data.nd[from][0], this.data.rt[rel][0], this.data.nd[to][0]]
      )),
      cfg: this.data.cfg ? cloneGraphConfig(this.data.cfg) : undefined,
    }
  }

  private rebuildAdjacency() {
    this.outgoing = Array.from({ length: this.nodes.length }, () => [])
    this.incoming = Array.from({ length: this.nodes.length }, () => [])

    this.links.forEach(([from, , to], index) => {
      this.outgoing[from]?.push(index)
      this.incoming[to]?.push(index)
    })
  }
}

function normalizeRelationTypes(input: unknown): GraphRelationTuple[] {
  if (!Array.isArray(input)) {
    throw new Error('Graph JSON must include "rt" as an array of relation definitions.')
  }

  return input.map((value, index) => {
    if (typeof value === 'string' && value.trim()) {
      return [value.trim(), DEFAULT_RELATION_COLORS[index % DEFAULT_RELATION_COLORS.length]]
    }

    if (!Array.isArray(value) || value.length < 2) {
      throw new Error(`Relation at rt[${index}] must be [label, color].`)
    }

    const [label, color] = value
    if (typeof label !== 'string' || !label.trim()) {
      throw new Error(`Relation label at rt[${index}] must be a non-empty string.`)
    }
    if (typeof color !== 'string' || !color.trim()) {
      throw new Error(`Relation color at rt[${index}] must be a non-empty string.`)
    }

    return [label.trim(), color.trim()]
  })
}

function normalizeNodes(input: unknown): ParsedGraphNodeTuple[] {
  if (!Array.isArray(input)) {
    throw new Error('Graph JSON must include "nd" as an array of nodes.')
  }

  return input.map((value, index) => {
    if (!Array.isArray(value) || value.length < 3) {
      throw new Error(`Node at nd[${index}] must be [id, title, description] or [id, title, description, [x, y]].`)
    }

    const [id, title, description, pos] = value
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error(`Node id at nd[${index}] must be a non-empty string.`)
    }
    if (typeof title !== 'string') {
      throw new Error(`Node title at nd[${index}] must be a string.`)
    }
    if (typeof description !== 'string') {
      throw new Error(`Node description at nd[${index}] must be a string.`)
    }

    if (pos === undefined || pos === null) {
      return [id.trim(), title, description, null]
    }

    if (!Array.isArray(pos) || pos.length < 2) {
      throw new Error(`Node position at nd[${index}] must be [x, y] when present.`)
    }

    const x = numberOrThrow(pos[0], `Node x position at nd[${index}] must be a number.`)
    const y = numberOrThrow(pos[1], `Node y position at nd[${index}] must be a number.`)

    return [id.trim(), title, description, [x, y]]
  })
}

function normalizeLinks(
  input: unknown,
  nodeCount: number,
  relationCount: number,
  nodeIdToIndex: Map<string, number>,
  relLabelToIndex: Map<string, number>,
): GraphLinkTuple[] {
  if (!Array.isArray(input)) {
    throw new Error('Graph JSON must include "ln" as an array of links.')
  }

  return input.map((value, index) => {
    if (!Array.isArray(value) || value.length < 3) {
      throw new Error(`Link at ln[${index}] must be [from, rel, to].`)
    }

    const from = resolveNodeRef(value[0], nodeIdToIndex, nodeCount, `Link "from" at ln[${index}]`)
    const rel = resolveRelRef(value[1], relLabelToIndex, relationCount, `Link "rel" at ln[${index}]`)
    const to = resolveNodeRef(value[2], nodeIdToIndex, nodeCount, `Link "to" at ln[${index}]`)

    const endpoints = normalizeLinkEndpointTuple(value[3], `Link endpoints at ln[${index}]`)
    return endpoints ? [from, rel, to, endpoints] : [from, rel, to]
  })
}

function resolveNodeRef(
  value: unknown,
  idToIndex: Map<string, number>,
  nodeCount: number,
  context: string,
): number {
  if (typeof value === 'string') {
    const index = idToIndex.get(value)
    if (index === undefined) {
      throw new Error(`${context} references unknown node id "${value}".`)
    }
    return index
  }

  const index = intOrThrow(value, `${context} must be a node id string or integer index.`)
  if (index < 0 || index >= nodeCount) {
    throw new Error(`${context} index ${index} is out of bounds.`)
  }
  return index
}

function resolveRelRef(
  value: unknown,
  labelToIndex: Map<string, number>,
  relationCount: number,
  context: string,
): number {
  if (typeof value === 'string') {
    const index = labelToIndex.get(value)
    if (index === undefined) {
      throw new Error(`${context} references unknown relation label "${value}".`)
    }
    return index
  }

  const index = intOrThrow(value, `${context} must be a relation label string or integer index.`)
  if (index < 0 || index >= relationCount) {
    throw new Error(`${context} index ${index} is out of bounds.`)
  }
  return index
}

function normalizeConfig(input: unknown): GraphConfig | undefined {
  if (input === undefined) {
    return { snap: 24, snapOn: true, io: createDefaultConnectorColors() }
  }
  if (!isRecord(input)) {
    throw new Error('"cfg" must be an object when present.')
  }

  const name = typeof input.name === 'string' ? input.name : undefined
  const desc = typeof input.desc === 'string' ? input.desc : undefined
  const snap = input.snap === undefined ? 24 : numberOrThrow(input.snap, '"cfg.snap" must be a number.')
  const snapOn = input.snapOn === undefined ? true : Boolean(input.snapOn)
  const sl = normalizeSlots(input.sl)
  const io = normalizeIo(input.io)

  return { ...(name !== undefined && { name }), ...(desc !== undefined && { desc }), snap, snapOn, sl, io }
}

function normalizeSlots(input: unknown): SlotConfig | undefined {
  if (input === undefined) {
    return undefined
  }
  if (!Array.isArray(input) || input.length < 4) {
    throw new Error('"cfg.sl" must be [top, right, bottom, left].')
  }

  return [
    positiveIntOrThrow(input[0], '"cfg.sl[0]" must be a positive integer.'),
    positiveIntOrThrow(input[1], '"cfg.sl[1]" must be a positive integer.'),
    positiveIntOrThrow(input[2], '"cfg.sl[2]" must be a positive integer.'),
    positiveIntOrThrow(input[3], '"cfg.sl[3]" must be a positive integer.'),
  ]
}

function cloneGraphConfig(config: GraphConfig): GraphConfig {
  const cloned: GraphConfig = {}

  if (config.name !== undefined) cloned.name = config.name
  if (config.desc !== undefined) cloned.desc = config.desc
  if (config.snap !== undefined) cloned.snap = config.snap
  if (config.snapOn !== undefined) cloned.snapOn = config.snapOn
  if (config.io) cloned.io = [...config.io]
  if (config.sl && !isLegacyDefaultSlotConfig(config.sl)) {
    cloned.sl = [...config.sl]
  }

  return cloned
}

function cloneLinkEndpointTuple(endpoints: LinkEndpointTuple): LinkEndpointTuple {
  return [
    cloneEndpointPoint(endpoints[0]),
    cloneEndpointPoint(endpoints[1]),
  ]
}

function cloneEndpointPoint(point: LinkEndpointPointTuple | null): LinkEndpointPointTuple | null {
  return point ? [point[0], point[1]] : null
}

function normalizeIo(input: unknown): [string, string] {
  if (input === undefined) {
    return createDefaultConnectorColors()
  }
  if (!Array.isArray(input) || input.length < 2) {
    throw new Error('"cfg.io" must be [inputColor, outputColor].')
  }

  const [inputColor, outputColor] = input
  if (typeof inputColor !== 'string' || !inputColor.trim()) {
    throw new Error('"cfg.io[0]" must be a non-empty string.')
  }
  if (typeof outputColor !== 'string' || !outputColor.trim()) {
    throw new Error('"cfg.io[1]" must be a non-empty string.')
  }

  return [inputColor.trim(), outputColor.trim()]
}

function removeSlotReusingLinks(links: GraphLinkTuple[]) {
  const kept: GraphLinkTuple[] = []
  const usedSlots = new Set<string>()
  let removedCount = 0

  for (const link of links) {
    const slotKeys = getLinkSlotKeys(link)
    const uniqueSlotKeys = new Set(slotKeys)
    const hasReuseConflict =
      slotKeys.length !== uniqueSlotKeys.size ||
      slotKeys.some((slotKey) => usedSlots.has(slotKey))

    if (hasReuseConflict) {
      removedCount += 1
      continue
    }

    uniqueSlotKeys.forEach((slotKey) => usedSlots.add(slotKey))
    kept.push(link)
  }

  return { links: kept, removedCount }
}

function hasSlotReuseConflict(candidate: GraphLinkTuple, links: GraphLinkTuple[], excludeIndex?: number) {
  const candidateSlotKeys = getLinkSlotKeys(candidate)
  if (candidateSlotKeys.length !== new Set(candidateSlotKeys).size) {
    return true
  }

  const usedSlots = new Set<string>()
  links.forEach((link, index) => {
    if (index === excludeIndex) {
      return
    }

    for (const slotKey of getLinkSlotKeys(link)) {
      usedSlots.add(slotKey)
    }
  })

  return candidateSlotKeys.some((slotKey) => usedSlots.has(slotKey))
}

function getLinkSlotKeys(link: GraphLinkTuple) {
  const endpoints = link[3]
  if (!endpoints) {
    return []
  }

  const slotKeys: string[] = []

  if (endpoints[0]) {
    slotKeys.push(`${link[0]}:${endpoints[0][0]}:${endpoints[0][1]}`)
  }

  if (endpoints[1]) {
    slotKeys.push(`${link[2]}:${endpoints[1][0]}:${endpoints[1][1]}`)
  }

  return slotKeys
}

function applyAutoLayout(nodes: ParsedGraphNodeTuple[], links: GraphLinkTuple[]): GraphNodeTuple[] {
  const cellWidth = NODE_WIDTH + 140
  const cellHeight = NODE_MAX_HEIGHT + 80
  const occupied = new Set<string>()
  const assigned: GraphNodeTuple[] = nodes.map(([id, title, description, pos]) => [
    id,
    title,
    description,
    pos ?? [0, 0],
  ])

  assigned.forEach(([, , , [x, y]], index) => {
    if (nodes[index][3]) {
      occupied.add(positionKey(x, y, cellWidth, cellHeight))
    }
  })

  const levels = calculateNodeLevels(nodes.length, links)
  const rowCounters = new Map<number, number>()

  assigned.forEach((node, index) => {
    if (nodes[index][3]) {
      return
    }

    const preferredColumn = levels[index]
    let row = rowCounters.get(preferredColumn) ?? 0
    let position = gridPosition(preferredColumn, row, cellWidth, cellHeight)

    while (occupied.has(positionKey(position[0], position[1], cellWidth, cellHeight))) {
      row += 1
      position = gridPosition(preferredColumn, row, cellWidth, cellHeight)
    }

    rowCounters.set(preferredColumn, row + 1)
    occupied.add(positionKey(position[0], position[1], cellWidth, cellHeight))
    node[3] = position
  })

  return assigned
}

function normalizeNodePositions(nodes: GraphNodeTuple[], cfg?: GraphConfig): GraphNodeTuple[] {
  return nodes.map(([id, title, description, [x, y]]) => {
    const [resolvedX, resolvedY] = snapWorldPoint(x, y, {
      enabled: cfg?.snapOn ?? true,
      size: cfg?.snap ?? 24,
    })
    return [id, title, description, [resolvedX, resolvedY]]
  })
}

function calculateNodeLevels(nodeCount: number, links: GraphLinkTuple[]) {
  return calculateDirectedNodeLevels(nodeCount, links, ([from, , to]) => [from, to] as const)
}

function gridPosition(column: number, row: number, cellWidth: number, cellHeight: number): [number, number] {
  return [column * cellWidth, row * cellHeight]
}

function positionKey(x: number, y: number, cellWidth: number, cellHeight: number) {
  return `${Math.round(x / cellWidth)}:${Math.round(y / cellHeight)}`
}

function intOrThrow(value: unknown, message: string) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(message)
  }
  return value
}

function positiveIntOrThrow(value: unknown, message: string) {
  const result = intOrThrow(value, message)
  if (result < 1) {
    throw new Error(message)
  }
  return result
}

function numberOrThrow(value: unknown, message: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(message)
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
