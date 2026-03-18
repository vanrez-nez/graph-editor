import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { normalizeGraphData, type GraphData, type ReadableGraphData } from '../graph/model'

const INDEX_KEY = 'idle-game:docs'
const DOC_PREFIX = 'idle-game:doc:'

export interface DocumentMeta {
  id: string
  name: string
  createdAt: number
  updatedAt: number
}

function readIndex(): DocumentMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export const useDocumentStore = defineStore('documents', () => {
  const documents = ref<DocumentMeta[]>(readIndex())

  const sortedDocuments = computed(() =>
    [...documents.value].sort((a, b) => b.updatedAt - a.updatedAt),
  )

  function persistIndex() {
    try {
      localStorage.setItem(INDEX_KEY, JSON.stringify(documents.value))
    } catch {
      window.alert('Storage full.')
    }
  }

  function saveDocument(name: string, data: ReadableGraphData) {
    const id = crypto.randomUUID()
    const now = Date.now()
    try {
      localStorage.setItem(DOC_PREFIX + id, JSON.stringify(data))
    } catch {
      window.alert('Storage full.')
      return
    }
    documents.value.push({ id, name, createdAt: now, updatedAt: now })
    persistIndex()
  }

  function overwriteDocument(id: string, data: ReadableGraphData, newName?: string) {
    try {
      localStorage.setItem(DOC_PREFIX + id, JSON.stringify(data))
    } catch {
      window.alert('Storage full.')
      return
    }
    const meta = documents.value.find(d => d.id === id)
    if (meta) {
      meta.updatedAt = Date.now()
      if (newName !== undefined) meta.name = newName
    }
    persistIndex()
  }

  function loadDocument(id: string): { data: GraphData, warnings: string[] } {
    const raw = localStorage.getItem(DOC_PREFIX + id)
    if (!raw) throw new Error('Document not found.')
    const warnings: string[] = []
    const data = normalizeGraphData(JSON.parse(raw), { warnings })
    return { data, warnings }
  }

  function deleteDocument(id: string) {
    localStorage.removeItem(DOC_PREFIX + id)
    documents.value = documents.value.filter(d => d.id !== id)
    persistIndex()
  }

  return {
    documents,
    sortedDocuments,
    saveDocument,
    overwriteDocument,
    loadDocument,
    deleteDocument,
  }
})
