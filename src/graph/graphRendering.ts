import { Graphics, Rectangle } from 'pixi.js'
import { APP_COLORS } from '../constants/colors'
import type { ConnectorAssignment, LinkRole, SlotSide } from './linkSlots'
import { clamp, parseColorValue } from './utils'

const EDGE_THICKNESS = 4
const EDGE_MIN_SCREEN_PX = 2
const EDGE_MAX_SCREEN_PX = 6
const EDGE_DIM_ALPHA = 0.25
const DASH_LENGTH = 14
const DASH_GAP = 10
export const EDGE_DASH_CYCLE = DASH_LENGTH + DASH_GAP
const EMPTY_SLOT_COLOR = 0x334557

export interface NodeFrameStyle {
  fillColor: number
  strokeColor: number
  strokeWidth: number
  stripeColor: number
  slotsActive: boolean
}

export interface SlotMarkerAssignment {
  role: LinkRole
  linkIndex: number
  slotIndex: number
}

export interface SlotMarkerState {
  side: SlotSide
  slotIndex: number
  x: number
  y: number
  size: number
  isDragTarget: boolean
  isEmptyHovered: boolean
  isVisibleByNodeState: boolean
  assignments: SlotMarkerAssignment[]
  hoveredLink: number | null
  hoveredSlot: { side: SlotSide, slotIndex: number } | null
  dragTargetColor: number
  inputConnectorColor: number | string
  outputConnectorColor: number | string
}

export interface EdgeRenderStyle {
  color: number | string
  alpha: number
  thickness: number
  dashed: boolean
}

export interface EdgeRenderState {
  style: EdgeRenderStyle
  bounds: Rectangle
}

export interface PreviewRenderStyle {
  color: number | string
  alpha: number
  thickness: number
}

export function computeNodeFrameStyle(params: {
  isSelected: boolean
  isConnected: boolean
  isHovered: boolean
  isHoverLinked: boolean
}) {
  const { isSelected, isConnected, isHovered, isHoverLinked } = params

  return {
    fillColor: isSelected
      ? 0x1f3044
      : isHovered
        ? 0x17212b
        : isConnected
          ? 0x182432
          : 0x11161d,
    strokeColor: isSelected
      ? 0x7bd0ff
      : isHovered
        ? 0x8fb7d3
        : isConnected
          ? 0x4f738f
          : 0x2d3947,
    strokeWidth: isHovered && !isSelected ? 2.5 : 2,
    stripeColor: isSelected
      ? 0x7bd0ff
      : isHovered
        ? 0x7ea9c6
        : isConnected
          ? 0x4a8cb4
          : 0x4d6276,
    slotsActive: isSelected || isConnected || isHovered || isHoverLinked,
  } satisfies NodeFrameStyle
}

export function renderNodeFrameBackground(graphics: Graphics, nodeHeight: number, style: NodeFrameStyle, nodeWidth: number) {
  graphics.clear()
  graphics.rect(0, 0, nodeWidth, nodeHeight).fill({ color: style.fillColor })
  graphics.rect(0, 0, nodeWidth, nodeHeight).stroke({ width: style.strokeWidth, color: style.strokeColor })
  graphics.rect(0, 0, 6, nodeHeight).fill({ color: style.stripeColor })
  graphics.rect(0, 0, nodeWidth, 28).fill({ color: 0xffffff, alpha: 0.04 })
}

export function renderSlotMarkers(graphics: Graphics, markers: SlotMarkerState[]) {
  for (const marker of markers) {
    if (!marker.assignments.length) {
      renderEmptySlotMarker(graphics, marker)
      continue
    }

    for (const assignment of marker.assignments) {
      const isHoverLinkedSlot = marker.hoveredLink !== null && assignment.linkIndex === marker.hoveredLink
      const isHovered = marker.hoveredSlot?.side === marker.side && marker.hoveredSlot.slotIndex === assignment.slotIndex
      graphics.rect(
        marker.x - marker.size / 2,
        marker.y - marker.size / 2,
        marker.size,
        marker.size,
      ).fill({
        color: assignment.role === 'source' ? marker.outputConnectorColor : marker.inputConnectorColor,
        alpha: isHovered || isHoverLinkedSlot || marker.isVisibleByNodeState ? 1 : 0.9,
      })

      if (isHovered || isHoverLinkedSlot) {
        const expand = isHovered ? 2.5 : 2
        const size = isHovered ? 5 : 4
        const strokeWidth = isHovered ? 1.5 : 1.25
        const strokeColor = isHovered ? 0xffffff : 0xfff3d6
        const alpha = isHovered ? 0.95 : 0.9

        graphics.rect(
          marker.x - marker.size / 2 - expand,
          marker.y - marker.size / 2 - expand,
          marker.size + size,
          marker.size + size,
        ).stroke({
          width: strokeWidth,
          color: strokeColor,
          alpha,
        })
      }
    }
  }
}

export function computeEdgeRenderStyle(params: {
  zoom: number
  relationColor: number | string
  isHighlighted: boolean
  isHovered: boolean
  isDimmed: boolean
  dashed: boolean
}) {
  const { zoom, relationColor, isHighlighted, isHovered, isDimmed, dashed } = params
  const isActive = isHighlighted || isHovered
  const color = isDimmed ? APP_COLORS.edgeDimmed : relationColor

  return {
    color,
    alpha: isDimmed ? EDGE_DIM_ALPHA : 1,
    dashed,
    thickness: getEdgeThicknessForZoom(zoom, isActive),
  } satisfies EdgeRenderStyle
}

export function getEdgeThicknessForZoom(zoom: number, isActive = false) {
  const baseThickness = isActive ? EDGE_THICKNESS + 2 : EDGE_THICKNESS
  return clamp(baseThickness, EDGE_MIN_SCREEN_PX / zoom, EDGE_MAX_SCREEN_PX / zoom)
}

export function renderEdgeSegments(
  graphics: Graphics,
  segments: Array<[number, number, number, number]>,
  style: EdgeRenderStyle,
  dashOffset: number,
) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let cumulativeDistance = 0

  for (const [x1, y1, x2, y2] of segments) {
    minX = Math.min(minX, x1, x2)
    minY = Math.min(minY, y1, y2)
    maxX = Math.max(maxX, x1, x2)
    maxY = Math.max(maxY, y1, y2)

    if (style.dashed) {
      cumulativeDistance = drawDashedAxisAlignedSegment(
        graphics,
        x1,
        y1,
        x2,
        y2,
        style.thickness,
        style.color,
        style.alpha,
        cumulativeDistance,
        dashOffset,
      )
    } else {
      drawAxisAlignedSegment(graphics, x1, y1, x2, y2, style.thickness, style.color, style.alpha)
    }
  }

  return {
    style,
    bounds: new Rectangle(
      minX - style.thickness,
      minY - style.thickness,
      maxX - minX + style.thickness * 2,
      maxY - minY + style.thickness * 2,
    ),
  } satisfies EdgeRenderState
}

export function renderPreviewSegments(
  graphics: Graphics,
  segments: Array<[number, number, number, number]>,
  style: PreviewRenderStyle,
) {
  for (const [x1, y1, x2, y2] of segments) {
    drawAxisAlignedSegment(graphics, x1, y1, x2, y2, style.thickness, style.color, style.alpha)
  }
}

function renderEmptySlotMarker(graphics: Graphics, marker: SlotMarkerState) {
  const fillColor = marker.isDragTarget
    ? marker.dragTargetColor
    : marker.isEmptyHovered
      ? 0x4a6070
      : marker.isVisibleByNodeState
        ? 0x5d7486
        : EMPTY_SLOT_COLOR
  const fillAlpha = marker.isDragTarget || marker.isEmptyHovered || marker.isVisibleByNodeState ? 1 : 0.9

  graphics.rect(
    marker.x - marker.size / 2,
    marker.y - marker.size / 2,
    marker.size,
    marker.size,
  ).fill({
    color: fillColor,
    alpha: fillAlpha,
  })

  if (marker.isDragTarget) {
    graphics.rect(
      marker.x - marker.size / 2 - 3,
      marker.y - marker.size / 2 - 3,
      marker.size + 6,
      marker.size + 6,
    ).stroke({
      width: 1.5,
      color: marker.dragTargetColor,
      alpha: 0.8,
    })
  }

  if (marker.isEmptyHovered) {
    graphics.rect(
      marker.x - marker.size / 2 - 2.5,
      marker.y - marker.size / 2 - 2.5,
      marker.size + 5,
      marker.size + 5,
    ).stroke({
      width: 1.5,
      color: 0xaabbcc,
      alpha: 0.9,
    })
  }
}

function drawAxisAlignedSegment(
  graphics: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: number | string,
  alpha: number,
) {
  if (x1 === x2) {
    const y = Math.min(y1, y2)
    const height = Math.max(1, Math.abs(y2 - y1))
    graphics.rect(x1 - thickness / 2, y - thickness / 2, thickness, height + thickness)
      .fill({ color, alpha })
    return
  }

  const x = Math.min(x1, x2)
  const width = Math.max(1, Math.abs(x2 - x1))
  graphics.rect(x - thickness / 2, y1 - thickness / 2, width + thickness, thickness)
    .fill({ color, alpha })
}

function drawDashedAxisAlignedSegment(
  graphics: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: number | string,
  alpha: number,
  cumulativeDistance: number,
  dashOffset: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const segLength = Math.abs(dx) + Math.abs(dy)
  if (segLength < 1) return cumulativeDistance

  const isVertical = x1 === x2
  const dir = isVertical ? (dy > 0 ? 1 : -1) : (dx > 0 ? 1 : -1)

  let travelled = 0
  const startPhase = ((cumulativeDistance - dashOffset) % EDGE_DASH_CYCLE + EDGE_DASH_CYCLE) % EDGE_DASH_CYCLE

  let phase = startPhase
  while (travelled < segLength) {
    const inDash = phase < DASH_LENGTH
    const phaseRemaining = inDash ? DASH_LENGTH - phase : DASH_GAP - (phase - DASH_LENGTH)
    const step = Math.min(phaseRemaining, segLength - travelled)

    if (inDash) {
      const t0 = travelled
      const t1 = travelled + step
      if (isVertical) {
        const ry = y1 + dir * t0
        const rh = dir * step
        const top = Math.min(ry, ry + rh)
        graphics.rect(x1 - thickness / 2, top, thickness, Math.abs(rh))
          .fill({ color, alpha })
      } else {
        const rx = x1 + dir * t0
        const rw = dir * step
        const left = Math.min(rx, rx + rw)
        graphics.rect(left, y1 - thickness / 2, Math.abs(rw), thickness)
          .fill({ color, alpha })
      }
    }

    travelled += step
    phase = (phase + step) % EDGE_DASH_CYCLE
  }

  return cumulativeDistance + segLength
}
