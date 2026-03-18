import { GraphStore, NODE_HEIGHT, NODE_WIDTH, type GraphData, type ReadableGraphData } from '../model'
import { buildSliceDocument, mergeSliceDocumentIntoStore, type SliceDocumentData } from '../slice'

type SerializableGraphData = GraphData | ReadableGraphData

interface OpenSliceRequest {
  id: number
  type: 'open'
  data: SerializableGraphData
  rootNodeIndexes: number[]
  nodeWidths: number[]
  nodeHeights: number[]
}

interface CloseSliceRequest {
  id: number
  type: 'close'
  parentData: SerializableGraphData
  sliceData: SerializableGraphData
  localToGlobalNodeIndexes: number[]
  originalVisibleGlobalNodeIndexes: number[]
  originalVisibleGlobalLinkIndexes: number[]
}

type SliceWorkerRequest = OpenSliceRequest | CloseSliceRequest

interface OpenSliceSuccess {
  id: number
  type: 'open'
  sliceDocument: SliceDocumentData
}

interface CloseSliceSuccess {
  id: number
  type: 'close'
  data: GraphData
  changed: boolean
}

interface SliceWorkerFailure {
  id: number
  error: string
}

function buildSliceDocumentMessage(request: OpenSliceRequest): OpenSliceSuccess {
  const store = new GraphStore(request.data)
  const sliceDocument = buildSliceDocument({
    rootNodeIndexes: request.rootNodeIndexes,
    store,
    getNodeWidth: (index) => request.nodeWidths[index] ?? NODE_WIDTH,
    getNodeHeight: (index) => request.nodeHeights[index] ?? NODE_HEIGHT,
  })

  return {
    id: request.id,
    type: 'open',
    sliceDocument,
  }
}

function buildCloseSliceMessage(request: CloseSliceRequest): CloseSliceSuccess {
  const parentStore = new GraphStore(request.parentData)
  const sliceStore = new GraphStore(request.sliceData)
  const changed = mergeSliceDocumentIntoStore({
    parentStore,
    sliceStore,
    localToGlobalNodeIndexes: request.localToGlobalNodeIndexes,
    originalVisibleGlobalNodeIndexes: request.originalVisibleGlobalNodeIndexes,
    originalVisibleGlobalLinkIndexes: request.originalVisibleGlobalLinkIndexes,
  })

  return {
    id: request.id,
    type: 'close',
    data: parentStore.data,
    changed,
  }
}

self.onmessage = (event: MessageEvent<SliceWorkerRequest>) => {
  const request = event.data

  try {
    if (request.type === 'open') {
      self.postMessage(buildSliceDocumentMessage(request))
      return
    }

    self.postMessage(buildCloseSliceMessage(request))
  } catch (error) {
    const message: SliceWorkerFailure = {
      id: request.id,
      error: error instanceof Error ? error.message : 'Slice worker failed.',
    }
    self.postMessage(message)
  }
}
