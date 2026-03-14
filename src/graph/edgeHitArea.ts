export interface EdgeHitArea {
  contains(x: number, y: number): boolean
}

function isWithinRange(value: number, start: number, end: number, tolerance: number) {
  const min = Math.min(start, end) - tolerance
  const max = Math.max(start, end) + tolerance
  return value >= min && value <= max
}

export function createEdgeHitArea(
  segments: Array<[number, number, number, number]>,
  tolerance: number,
): EdgeHitArea {
  return {
    contains(x: number, y: number) {
      return segments.some(([x1, y1, x2, y2]) => {
        if (x1 === x2) {
          return Math.abs(x - x1) <= tolerance && isWithinRange(y, y1, y2, tolerance)
        }

        if (y1 === y2) {
          return Math.abs(y - y1) <= tolerance && isWithinRange(x, x1, x2, tolerance)
        }

        return false
      })
    },
  }
}
