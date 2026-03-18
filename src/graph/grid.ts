import { snapValue } from './utils'

const MIN_GRID_SIZE = 1
const DEFAULT_BACKGROUND_GRID_SIZE = 40

export interface GridSettings {
  enabled: boolean
  size: number
}

export function getGridSize(settings: GridSettings) {
  return Math.max(MIN_GRID_SIZE, Math.round(settings.size) || MIN_GRID_SIZE)
}

export function snapWorldValue(value: number, settings: GridSettings) {
  if (!settings.enabled) {
    return value
  }

  return snapValue(value, getGridSize(settings))
}

export function snapWorldPoint(x: number, y: number, settings: GridSettings): [number, number] {
  return [
    snapWorldValue(x, settings),
    snapWorldValue(y, settings),
  ]
}

export function getVisibleGridStep(settings: GridSettings, zoom: number, minScreenStep: number) {
  let step = settings.enabled ? getGridSize(settings) : DEFAULT_BACKGROUND_GRID_SIZE

  while (step * zoom < minScreenStep) {
    step *= 2
  }

  return step
}
