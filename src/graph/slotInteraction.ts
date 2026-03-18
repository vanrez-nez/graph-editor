import type { SlotSide } from './linkSlots'
import { parseColorValue } from './utils'

export function getDragTargetColor(relIndex: number, getRelationColor: (index: number) => number | string) {
  if (relIndex < 0) return 0x7bd0ff
  return parseColorValue(getRelationColor(relIndex))
}

export function getChangedSlotTargetNodeIndexes(
  previousTarget: { nodeIndex: number, side: SlotSide, slotIndex: number } | null,
  nextTarget: { nodeIndex: number, side: SlotSide, slotIndex: number } | null,
) {
  const changed = new Set<number>()

  if (
    previousTarget?.nodeIndex === nextTarget?.nodeIndex &&
    previousTarget?.side === nextTarget?.side &&
    previousTarget?.slotIndex === nextTarget?.slotIndex
  ) {
    return changed
  }

  if (previousTarget) {
    changed.add(previousTarget.nodeIndex)
  }
  if (nextTarget) {
    changed.add(nextTarget.nodeIndex)
  }

  return changed
}
