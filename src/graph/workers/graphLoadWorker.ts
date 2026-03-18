import { normalizeGraphData, type GraphData } from '../model'

interface GraphLoadRequest {
  id: number
  raw: string
}

interface GraphLoadSuccess {
  id: number
  data: GraphData
  warnings: string[]
}

interface GraphLoadFailure {
  id: number
  error: string
}

self.onmessage = (event: MessageEvent<GraphLoadRequest>) => {
  const { id, raw } = event.data

  try {
    const warnings: string[] = []
    const data = normalizeGraphData(JSON.parse(raw), { warnings })
    const message: GraphLoadSuccess = { id, data, warnings }
    self.postMessage(message)
  } catch (error) {
    const message: GraphLoadFailure = {
      id,
      error: error instanceof Error ? error.message : 'Invalid graph file.',
    }
    self.postMessage(message)
  }
}
