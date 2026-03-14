import type { GraphData } from './model'

const MAX_UNDO = 50

export class UndoManager {
  private undoStack: GraphData[] = []
  private redoStack: GraphData[] = []

  snapshot(data: GraphData) {
    this.undoStack.push(structuredClone(data))
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift()
    }
    this.redoStack.length = 0
  }

  undo(current: GraphData): GraphData | null {
    const previous = this.undoStack.pop()
    if (!previous) {
      return null
    }
    this.redoStack.push(structuredClone(current))
    return previous
  }

  redo(current: GraphData): GraphData | null {
    const next = this.redoStack.pop()
    if (!next) {
      return null
    }
    this.undoStack.push(structuredClone(current))
    return next
  }

  clear() {
    this.undoStack.length = 0
    this.redoStack.length = 0
  }
}
