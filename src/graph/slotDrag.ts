import type { EdgeEndpoint } from './edgeRouting'
import type { GraphLinkTuple } from './model'
import type { LinkEndpointPreferences, LinkRole, SlotSide } from './linkSlots'
import type { SlotDragTarget } from './slotHitTesting'

export interface SlotDragState {
  pointerId: number
  sourceNodeIndex: number
  sourceSide: SlotSide
  sourceSlotIndex: number
  role: LinkRole
  linkIndex: number | null
  relIndex: number
  anchorX: number
  anchorY: number
  currentX: number
  currentY: number
  moved: boolean
  target: SlotDragTarget | null
}

export interface SlotEndpointAssignment {
  side: SlotSide
  slotIndex: number
}

export type SlotDragResolution =
  | { kind: 'noop' }
  | { kind: 'delete-link', linkIndex: number }
  | {
      kind: 'update-link'
      linkIndex: number
      from: number
      rel: number
      to: number
      endpoints: LinkEndpointPreferences
    }
  | {
      kind: 'create-link'
      from: number
      rel: number
      to: number
      endpoints: LinkEndpointPreferences
    }

export function createSlotDragState(input: Omit<SlotDragState, 'currentX' | 'currentY' | 'moved' | 'target'>): SlotDragState {
  return {
    ...input,
    currentX: input.anchorX,
    currentY: input.anchorY,
    moved: false,
    target: null,
  }
}

export function shouldStartSlotDrag(
  anchorScreenX: number,
  anchorScreenY: number,
  pointerScreenX: number,
  pointerScreenY: number,
  threshold: number,
) {
  return (
    Math.abs(pointerScreenX - anchorScreenX) >= threshold ||
    Math.abs(pointerScreenY - anchorScreenY) >= threshold
  )
}

export function inferCursorSide(anchorX: number, anchorY: number, cursorX: number, cursorY: number): SlotSide {
  const dx = cursorX - anchorX
  const dy = cursorY - anchorY

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'left' : 'right'
  }

  return dy >= 0 ? 'top' : 'bottom'
}

export function getDraggedExistingLinkEndpoints(params: {
  dragState: SlotDragState | null
  linkIndex: number
  fixedSource: EdgeEndpoint | null
  fixedTarget: EdgeEndpoint | null
}) {
  const { dragState, linkIndex, fixedSource, fixedTarget } = params
  if (!dragState || !dragState.moved || dragState.linkIndex !== linkIndex) {
    return null
  }

  const { currentX, currentY, target, role } = dragState
  if (role === 'source') {
    if (!fixedTarget) {
      return null
    }

    return {
      source: {
        x: target ? target.x : currentX,
        y: target ? target.y : currentY,
        side: target ? target.side : inferCursorSide(fixedTarget.x, fixedTarget.y, currentX, currentY),
      },
      target: fixedTarget,
    }
  }

  if (!fixedSource) {
    return null
  }

  return {
    source: fixedSource,
    target: {
      x: target ? target.x : currentX,
      y: target ? target.y : currentY,
      side: target ? target.side : inferCursorSide(fixedSource.x, fixedSource.y, currentX, currentY),
    },
  }
}

export function resolveSlotDragResolution(params: {
  dragState: SlotDragState
  link: GraphLinkTuple | null
  fixedEndpoint: SlotEndpointAssignment | null
}) {
  const { dragState, link, fixedEndpoint } = params
  const { sourceNodeIndex, sourceSide, sourceSlotIndex, role, linkIndex, relIndex, target } = dragState

  if (linkIndex !== null) {
    if (!target || relIndex < 0) {
      return { kind: 'delete-link', linkIndex } satisfies SlotDragResolution
    }
    if (!link) {
      return { kind: 'noop' } satisfies SlotDragResolution
    }

    const movedIsSource = role === 'source'
    const endpoints: LinkEndpointPreferences = {
      source: movedIsSource
        ? { side: target.side, slot: target.slotIndex }
        : fixedEndpoint ? { side: fixedEndpoint.side, slot: fixedEndpoint.slotIndex } : null,
      target: movedIsSource
        ? fixedEndpoint ? { side: fixedEndpoint.side, slot: fixedEndpoint.slotIndex } : null
        : { side: target.side, slot: target.slotIndex },
    }

    return {
      kind: 'update-link',
      linkIndex,
      from: movedIsSource ? target.nodeIndex : link[0],
      rel: link[1],
      to: movedIsSource ? link[2] : target.nodeIndex,
      endpoints,
    } satisfies SlotDragResolution
  }

  if (!target || relIndex < 0 || target.nodeIndex === sourceNodeIndex) {
    return { kind: 'noop' } satisfies SlotDragResolution
  }

  if (role === 'source') {
    return {
      kind: 'create-link',
      from: sourceNodeIndex,
      rel: relIndex,
      to: target.nodeIndex,
      endpoints: {
        source: { side: sourceSide, slot: sourceSlotIndex },
        target: { side: target.side, slot: target.slotIndex },
      },
    } satisfies SlotDragResolution
  }

  return {
    kind: 'create-link',
    from: target.nodeIndex,
    rel: relIndex,
    to: sourceNodeIndex,
    endpoints: {
      source: { side: target.side, slot: target.slotIndex },
      target: { side: sourceSide, slot: sourceSlotIndex },
    },
  } satisfies SlotDragResolution
}
