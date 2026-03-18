import type { GraphData } from '../model'

interface GraphLoadResponse {
  data: GraphData
  warnings: string[]
}

interface GraphLoadSuccessMessage {
  id: number
  data: GraphData
  warnings: string[]
}

interface GraphLoadFailureMessage {
  id: number
  error: string
}

type GraphLoadWorkerMessage = GraphLoadSuccessMessage | GraphLoadFailureMessage

let worker: Worker | null = null
let requestId = 0
const pending = new Map<number, {
  resolve: (value: GraphLoadResponse) => void
  reject: (reason?: unknown) => void
}>()

function getWorker() {
  if (worker) {
    return worker
  }

  worker = new Worker(new URL('./graphLoadWorker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener('message', (event: MessageEvent<GraphLoadWorkerMessage>) => {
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

    entry.resolve({
      data: event.data.data,
      warnings: event.data.warnings,
    })
  })

  worker.addEventListener('error', (event) => {
    const error = new Error(event.message || 'Graph loader worker failed.')
    for (const [, entry] of pending) {
      entry.reject(error)
    }
    pending.clear()
    worker?.terminate()
    worker = null
  })

  return worker
}

export function loadGraphDataInWorker(raw: string) {
  const id = requestId++
  const activeWorker = getWorker()

  return new Promise<GraphLoadResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    activeWorker.postMessage({ id, raw })
  })
}
