import { assign, createActor, setup, type ActorRefFrom, type SnapshotFrom } from 'xstate'
import {
  type MarqueeState,
  type NodeDragState,
  type PanState,
} from './interactionState'
import type { SlotDragState } from './slotDrag'

export type EditorInteractionKind = 'idle' | 'node-drag' | 'pan' | 'marquee' | 'slot-drag'
export type EditorHoverTarget = 'node' | 'link' | 'slot'

type EditorInteractionTag =
  | 'kind.idle'
  | 'kind.node-drag'
  | 'kind.pan'
  | 'kind.marquee'
  | 'kind.slot-drag'
  | 'hover.node'
  | 'hover.link'
  | 'hover.slot'
  | 'slot.visuals'
  | 'slot.hit-areas'
  | 'shortcut.all'
  | 'shortcut.pan'
  | 'cursor.default'
  | 'cursor.grab'
  | 'cursor.grabbing'
  | 'cursor.crosshair'

interface EditorInteractionContext {
  nodeDrag: NodeDragState | null
  pan: PanState | null
  marquee: MarqueeState | null
  slotDrag: SlotDragState | null
}

type EditorInteractionEvent =
  | { type: 'reset' }
  | { type: 'start.nodeDrag'; drag: NodeDragState }
  | { type: 'update.nodeDrag'; drag: NodeDragState }
  | { type: 'finish.nodeDrag' }
  | { type: 'start.pan'; pan: PanState }
  | { type: 'update.pan'; pan: PanState }
  | { type: 'finish.pan' }
  | { type: 'start.marquee'; marquee: MarqueeState }
  | { type: 'update.marquee'; marquee: MarqueeState }
  | { type: 'finish.marquee' }
  | { type: 'start.slotDrag'; slotDrag: SlotDragState }
  | { type: 'update.slotDrag'; slotDrag: SlotDragState }
  | { type: 'finish.slotDrag' }

type NodePointerStartResult = 'node-drag' | 'slot-drag' | null
type StagePointerStartResult = 'pan' | 'marquee' | null

const HOVER_TAG_BY_TARGET: Record<EditorHoverTarget, EditorInteractionTag> = {
  node: 'hover.node',
  link: 'hover.link',
  slot: 'hover.slot',
}

const KIND_TAGS: Record<EditorInteractionKind, EditorInteractionTag> = {
  idle: 'kind.idle',
  'node-drag': 'kind.node-drag',
  pan: 'kind.pan',
  marquee: 'kind.marquee',
  'slot-drag': 'kind.slot-drag',
}

const SHORTCUT_TAGS: Record<string, EditorInteractionTag[]> = {
  pan: ['shortcut.all', 'shortcut.pan'],
}

const CURSOR_PRIORITY: Array<[EditorInteractionTag, string]> = [
  ['cursor.grabbing', 'grabbing'],
  ['cursor.crosshair', 'crosshair'],
  ['cursor.grab', 'grab'],
]

function createInitialContext(): EditorInteractionContext {
  return {
    nodeDrag: null,
    pan: null,
    marquee: null,
    slotDrag: null,
  }
}

const editorInteractionMachine = setup({
  types: {
    context: {} as EditorInteractionContext,
    events: {} as EditorInteractionEvent,
    tags: {} as EditorInteractionTag,
  },
  actions: {
    clearAll: assign(() => createInitialContext()),
    setNodeDrag: assign(({ event }) => {
      if (event.type !== 'start.nodeDrag' && event.type !== 'update.nodeDrag') {
        return {}
      }

      return { nodeDrag: event.drag }
    }),
    clearNodeDrag: assign(() => ({ nodeDrag: null })),
    setPan: assign(({ event }) => {
      if (event.type !== 'start.pan' && event.type !== 'update.pan') {
        return {}
      }

      return { pan: event.pan }
    }),
    clearPan: assign(() => ({ pan: null })),
    setMarquee: assign(({ event }) => {
      if (event.type !== 'start.marquee' && event.type !== 'update.marquee') {
        return {}
      }

      return { marquee: event.marquee }
    }),
    clearMarquee: assign(() => ({ marquee: null })),
    setSlotDrag: assign(({ event }) => {
      if (event.type !== 'start.slotDrag' && event.type !== 'update.slotDrag') {
        return {}
      }

      return { slotDrag: event.slotDrag }
    }),
    clearSlotDrag: assign(() => ({ slotDrag: null })),
  },
}).createMachine({
  id: 'editorInteraction',
  initial: 'idle',
  context: createInitialContext(),
  on: {
    reset: {
      target: '.idle',
      actions: 'clearAll',
    },
  },
  states: {
    idle: {
      tags: [
        'kind.idle',
        'hover.node',
        'hover.link',
        'hover.slot',
        'slot.visuals',
        'slot.hit-areas',
        'shortcut.all',
        'cursor.default',
      ],
      on: {
        'start.nodeDrag': {
          target: 'nodeDrag.pending',
          actions: 'setNodeDrag',
        },
        'start.pan': {
          target: 'pan.pending',
          actions: 'setPan',
        },
        'start.marquee': {
          target: 'marquee.pending',
          actions: 'setMarquee',
        },
        'start.slotDrag': {
          target: 'slotDrag.pending',
          actions: 'setSlotDrag',
        },
      },
    },
    nodeDrag: {
      tags: ['kind.node-drag'],
      initial: 'pending',
      exit: 'clearNodeDrag',
      on: {
        'finish.nodeDrag': {
          target: 'idle',
        },
      },
      states: {
        pending: {
          tags: ['cursor.grab'],
          on: {
            'update.nodeDrag': {
              target: 'moving',
              actions: 'setNodeDrag',
            },
          },
        },
        moving: {
          tags: ['cursor.grabbing'],
          on: {
            'update.nodeDrag': {
              actions: 'setNodeDrag',
            },
          },
        },
      },
    },
    pan: {
      tags: ['kind.pan', 'shortcut.pan'],
      initial: 'pending',
      exit: 'clearPan',
      on: {
        'finish.pan': {
          target: 'idle',
        },
      },
      states: {
        pending: {
          tags: ['cursor.grab'],
          on: {
            'update.pan': {
              target: 'moving',
              actions: 'setPan',
            },
          },
        },
        moving: {
          tags: ['cursor.grabbing'],
          on: {
            'update.pan': {
              actions: 'setPan',
            },
          },
        },
      },
    },
    marquee: {
      tags: ['kind.marquee'],
      initial: 'pending',
      exit: 'clearMarquee',
      on: {
        'finish.marquee': {
          target: 'idle',
        },
      },
      states: {
        pending: {
          tags: ['cursor.crosshair'],
          on: {
            'update.marquee': {
              target: 'moving',
              actions: 'setMarquee',
            },
          },
        },
        moving: {
          tags: ['cursor.crosshair'],
          on: {
            'update.marquee': {
              actions: 'setMarquee',
            },
          },
        },
      },
    },
    slotDrag: {
      tags: ['kind.slot-drag', 'hover.slot', 'slot.visuals'],
      initial: 'pending',
      exit: 'clearSlotDrag',
      on: {
        'finish.slotDrag': {
          target: 'idle',
        },
      },
      states: {
        pending: {
          tags: ['cursor.crosshair'],
          on: {
            'update.slotDrag': {
              target: 'moving',
              actions: 'setSlotDrag',
            },
          },
        },
        moving: {
          tags: ['cursor.crosshair'],
          on: {
            'update.slotDrag': {
              actions: 'setSlotDrag',
            },
          },
        },
      },
    },
  },
})

function sendIfAllowed(actor: EditorInteractionActor, event: EditorInteractionEvent) {
  const snapshot = actor.getSnapshot()
  if (!snapshot.can(event)) {
    return false
  }

  actor.send(event)
  return true
}

export type EditorInteractionActor = ActorRefFrom<typeof editorInteractionMachine>
export type EditorInteractionState = SnapshotFrom<typeof editorInteractionMachine>

export function createEditorInteractionActor() {
  const actor = createActor(editorInteractionMachine)
  actor.start()
  return actor
}

export function resetInteraction(actor: EditorInteractionActor) {
  actor.send({ type: 'reset' })
}

export function beginNodePointerInteraction(
  actor: EditorInteractionActor,
  params: {
    drag: NodeDragState
    slotDrag: SlotDragState | null
  },
): NodePointerStartResult {
  const candidates: Array<{ kind: NonNullable<NodePointerStartResult>, event: EditorInteractionEvent }> = []
  if (params.slotDrag) {
    candidates.push({
      kind: 'slot-drag',
      event: { type: 'start.slotDrag', slotDrag: params.slotDrag },
    })
  }
  candidates.push({
    kind: 'node-drag',
    event: { type: 'start.nodeDrag', drag: params.drag },
  })
  const match = candidates.find(({ event }) => actor.getSnapshot().can(event))
  if (!match) {
    return null
  }

  actor.send(match.event)
  return match.kind
}

export function beginStagePointerInteraction(
  actor: EditorInteractionActor,
  params: {
    spacePressed: boolean
    pan: PanState
    marquee: MarqueeState
  },
): StagePointerStartResult {
  const candidates = params.spacePressed
    ? [
        {
          kind: 'pan' as const,
          event: { type: 'start.pan', pan: params.pan } satisfies EditorInteractionEvent,
        },
      ]
    : [
        {
          kind: 'marquee' as const,
          event: { type: 'start.marquee', marquee: params.marquee } satisfies EditorInteractionEvent,
        },
      ]

  const match = candidates.find(({ event }) => actor.getSnapshot().can(event))
  if (!match) {
    return null
  }

  actor.send(match.event)
  return match.kind
}

export function updateNodeDragInteraction(actor: EditorInteractionActor, drag: NodeDragState) {
  return sendIfAllowed(actor, { type: 'update.nodeDrag', drag })
}

export function finishNodeDragInteraction(actor: EditorInteractionActor) {
  return sendIfAllowed(actor, { type: 'finish.nodeDrag' })
}

export function updatePanInteraction(actor: EditorInteractionActor, pan: PanState) {
  return sendIfAllowed(actor, { type: 'update.pan', pan })
}

export function finishPanInteraction(actor: EditorInteractionActor) {
  return sendIfAllowed(actor, { type: 'finish.pan' })
}

export function updateMarqueeInteraction(actor: EditorInteractionActor, marquee: MarqueeState) {
  return sendIfAllowed(actor, { type: 'update.marquee', marquee })
}

export function finishMarqueeInteraction(actor: EditorInteractionActor) {
  return sendIfAllowed(actor, { type: 'finish.marquee' })
}

export function updateSlotDragInteraction(actor: EditorInteractionActor, slotDrag: SlotDragState) {
  return sendIfAllowed(actor, { type: 'update.slotDrag', slotDrag })
}

export function finishSlotDragInteraction(actor: EditorInteractionActor) {
  return sendIfAllowed(actor, { type: 'finish.slotDrag' })
}

export function getInteractionKind(state: EditorInteractionState): EditorInteractionKind {
  const kind = (Object.keys(KIND_TAGS) as EditorInteractionKind[]).find((key) => state.hasTag(KIND_TAGS[key]))
  return kind ?? 'idle'
}

export function getNodeDragState(state: EditorInteractionState) {
  return state.hasTag('kind.node-drag') ? state.context.nodeDrag : null
}

export function getPanState(state: EditorInteractionState) {
  return state.hasTag('kind.pan') ? state.context.pan : null
}

export function getMarqueeState(state: EditorInteractionState) {
  return state.hasTag('kind.marquee') ? state.context.marquee : null
}

export function getSlotDragState(state: EditorInteractionState) {
  return state.hasTag('kind.slot-drag') ? state.context.slotDrag : null
}

export function canHoverInteractionTarget(state: EditorInteractionState, target: EditorHoverTarget) {
  return state.hasTag(HOVER_TAG_BY_TARGET[target])
}

export function getNodeSlotInteractivity(state: EditorInteractionState, slotsActive: boolean) {
  return {
    slotsVisible: slotsActive && state.hasTag('slot.visuals'),
    slotHitAreasActive: slotsActive && state.hasTag('slot.hit-areas'),
  }
}

export function shouldClearSelectionOnStagePointerDown(startedInteraction: StagePointerStartResult, shiftKey: boolean) {
  return startedInteraction === 'marquee' && !shiftKey
}

export function shouldClearSelectionOnPanPointerUp(state: EditorInteractionState, spacePressed: boolean) {
  return state.matches({ pan: 'pending' }) && !spacePressed
}

export function getCursorForInteractionState(state: EditorInteractionState, spacePressed: boolean) {
  const resolvedCursor = CURSOR_PRIORITY.find(([tag]) => state.hasTag(tag))?.[1]
  if (resolvedCursor) {
    return resolvedCursor
  }

  return spacePressed ? 'grab' : 'default'
}

export function isShortcutAllowedForInteraction(state: EditorInteractionState, shortcutId: string) {
  const requiredTags = SHORTCUT_TAGS[shortcutId] ?? ['shortcut.all']
  return requiredTags.some((tag) => state.hasTag(tag))
}
