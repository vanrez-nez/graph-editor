import type { GraphData, ReadableGraphData } from '../model'
import type { SliceDocumentData } from '../slice'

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

interface OpenSliceSuccessMessage {
  id: number
  type: 'open'
  sliceDocument: SliceDocumentData
}

interface CloseSliceSuccessMessage {
  id: number
  type: 'close'
  data: GraphData
  changed: boolean
}

interface SliceWorkerFailureMessage {
  id: number
  error: string
}

type SliceWorkerMessage =
  | OpenSliceSuccessMessage
  | CloseSliceSuccessMessage
  | SliceWorkerFailureMessage

interface PendingRequest<T> {
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

let worker: Worker | null = null
let requestId = 0
const pending = new Map<number, PendingRequest<unknown>>()

function sanitizeWorkerPayload<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function getWorker() {
  if (worker) {
    return worker
  }

  worker = new Worker(new URL('./sliceWorker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener('message', (event: MessageEvent<SliceWorkerMessage>) => {
    const { id } = event.data
    const entry = pending.get(id)
    if (!entry) {
      return
    }

    pending.delete(id)
    if ('error' in event.data) {
      entry.reject(new Error(event.data.error))
      return
    }

    entry.resolve(event.data)
  })

  worker.addEventListener('error', (event) => {
    const error = new Error(event.message || 'Slice worker failed.')
    for (const [, entry] of pending) {
      entry.reject(error)
    }
    pending.clear()
    worker?.terminate()
    worker = null
  })

  return worker
}

function postSliceWorkerRequest<T>(request: SliceWorkerRequest) {
  const activeWorker = getWorker()
  const payload = sanitizeWorkerPayload(request)

  return new Promise<T>((resolve, reject) => {
    pending.set(request.id, { resolve, reject })
    activeWorker.postMessage(payload)
  })
}

export function buildSliceDocumentInWorker(params: {
  data: SerializableGraphData
  rootNodeIndexes: number[]
  nodeWidths: number[]
  nodeHeights: number[]
}) {
  const id = requestId++
  return postSliceWorkerRequest<OpenSliceSuccessMessage>({
    id,
    type: 'open',
    data: params.data,
    rootNodeIndexes: params.rootNodeIndexes,
    nodeWidths: params.nodeWidths,
    nodeHeights: params.nodeHeights,
  }).then((message) => message.sliceDocument)
}

export function mergeSliceDocumentInWorker(params: {
  parentData: SerializableGraphData
  sliceData: SerializableGraphData
  localToGlobalNodeIndexes: number[]
  originalVisibleGlobalNodeIndexes: number[]
  originalVisibleGlobalLinkIndexes: number[]
}) {
  const id = requestId++
  return postSliceWorkerRequest<CloseSliceSuccessMessage>({
    id,
    type: 'close',
    parentData: params.parentData,
    sliceData: params.sliceData,
    localToGlobalNodeIndexes: params.localToGlobalNodeIndexes,
    originalVisibleGlobalNodeIndexes: params.originalVisibleGlobalNodeIndexes,
    originalVisibleGlobalLinkIndexes: params.originalVisibleGlobalLinkIndexes,
  }).then((message) => ({
    data: message.data,
    changed: message.changed,
  }))
}
