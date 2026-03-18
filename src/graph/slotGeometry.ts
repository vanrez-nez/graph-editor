export type SlotGeometrySide = 'top' | 'right' | 'bottom' | 'left'
export type SlotConfig = [top: number, right: number, bottom: number, left: number]

export const HORIZONTAL_SLOT_PADDING = 18
export const VERTICAL_SLOT_PADDING = 14

const LEGACY_DEFAULT_SLOT_CONFIG: SlotConfig = [2, 4, 2, 4]
const AUTO_SLOT_TARGET_SPACING = 72
const MIN_AUTO_SLOT_COUNT = 2

export function getSlotAxisMetrics(
  side: SlotGeometrySide,
  slotCount: number,
  nodeWidth: number,
  nodeHeight: number,
) {
  const resolvedSlotCount = Math.max(slotCount, 1)
  const isVerticalSide = side === 'left' || side === 'right'
  const padding = isVerticalSide ? VERTICAL_SLOT_PADDING : HORIZONTAL_SLOT_PADDING
  const sideLength = isVerticalSide ? nodeHeight : nodeWidth
  const usableLength = Math.max(1, sideLength - padding * 2)

  return {
    padding,
    slotCount: resolvedSlotCount,
    step: usableLength / resolvedSlotCount,
    usableLength,
  }
}

export function getAutomaticSlotCount(
  side: SlotGeometrySide,
  nodeWidth: number,
  nodeHeight: number,
) {
  const { usableLength } = getSlotAxisMetrics(side, 1, nodeWidth, nodeHeight)
  return Math.max(MIN_AUTO_SLOT_COUNT, Math.floor(usableLength / AUTO_SLOT_TARGET_SPACING))
}

export function getAutomaticSlotConfig(nodeWidth: number, nodeHeight: number): SlotConfig {
  return [
    getAutomaticSlotCount('top', nodeWidth, nodeHeight),
    getAutomaticSlotCount('right', nodeWidth, nodeHeight),
    getAutomaticSlotCount('bottom', nodeWidth, nodeHeight),
    getAutomaticSlotCount('left', nodeWidth, nodeHeight),
  ]
}

export function isLegacyDefaultSlotConfig(slotConfig: SlotConfig | undefined) {
  if (!slotConfig) {
    return false
  }

  return slotConfig.every((value, index) => value === LEGACY_DEFAULT_SLOT_CONFIG[index])
}

export function resolveSlotConfig(
  configuredSlots: SlotConfig | undefined,
  nodeWidth: number,
  nodeHeight: number,
) {
  if (configuredSlots && !isLegacyDefaultSlotConfig(configuredSlots)) {
    return configuredSlots
  }

  return getAutomaticSlotConfig(nodeWidth, nodeHeight)
}
