import { assign, createActor, setup, type ActorRefFrom, type SnapshotFrom } from 'xstate'
import {
  type MarqueeState,
  type NodeDragState,
  type PanState,
} from './interactionState'
import type { SlotDragState } from './slotDrag'
import type { HoveredSlotLike } from './editorViewState'
import type { GraphLinkTuple } from './model'
import { getAffectedNodeIndexesForHoveredLinkChange, isSameHoveredSlot } from './highlightState'

export type EditorInteractionKind = 'idle' | 'node-drag' | 'pan' | 'marquee' | 'slot-drag'
export type EditorHoverTarget = 'node' | 'link' | 'slot'
export type ResolvedEditorInteraction =
  | { kind: 'idle' }
  | { kind: 'node-drag'; drag: NodeDragState }
  | { kind: 'pan'; pan: PanState }
  | { kind: 'marquee'; marquee: MarqueeState }
  | { kind: 'slot-drag'; slotDrag: SlotDragState }
type EditorMachineStateKey =
  | 'idle'
  | 'nodeDrag.pending'
  | 'nodeDrag.moving'
  | 'pan.pending'
  | 'pan.moving'
  | 'marquee.pending'
  | 'marquee.moving'
  | 'slotDrag.pending'
  | 'slotDrag.moving'

export interface EditorInteractionUiState {
  cursor: string
  slotVisualsVisible: boolean
  slotHitAreasActive: boolean
  hoverTargets: Record<EditorHoverTarget, boolean>
}

export interface InteractionTransitionEffects {
  cursorChanged: boolean
  shouldRefreshHighlights: boolean
  redrawNodeIndexes: Set<number>
  hoveredSlotCursorNode: number | null
}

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
  spacePressed: boolean
  selectedNodes: Set<number>
  selectedNode: number | null
  selectedLink: number | null
  hoveredNode: number | null
  hoveredLink: number | null
  hoveredSlot: HoveredSlotLike | null
}

type EditorInteractionEvent =
  | { type: 'reset' }
  | { type: 'press.space' }
  | { type: 'release.space' }
  | { type: 'set.nodeSelection'; nodeIndexes: Iterable<number>; selectedNode: number | null }
  | { type: 'set.linkSelection'; selectedLink: number | null }
  | { type: 'clear.selection' }
  | { type: 'set.hoveredNode'; index: number | null }
  | { type: 'set.hoveredLink'; index: number | null }
  | { type: 'set.hoveredSlot'; slot: HoveredSlotLike | null }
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

const DEFAULT_HOVER_TARGETS: Record<EditorHoverTarget, boolean> = {
  node: false,
  link: false,
  slot: false,
}

const INTERACTION_UI_BY_STATE_KEY: Record<EditorMachineStateKey, Omit<EditorInteractionUiState, 'cursor'> & {
  cursor: 'default' | 'grab' | 'grabbing' | 'crosshair'
  kind: EditorInteractionKind
  clearsSelectionOnPanPointerUp: boolean
  shortcutMode: 'none' | 'all' | 'pan'
}> = {
  idle: {
    kind: 'idle',
    cursor: 'default',
    slotVisualsVisible: true,
    slotHitAreasActive: true,
    hoverTargets: { node: true, link: true, slot: true },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'all',
  },
  'nodeDrag.pending': {
    kind: 'node-drag',
    cursor: 'grab',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
  'nodeDrag.moving': {
    kind: 'node-drag',
    cursor: 'grabbing',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
  'pan.pending': {
    kind: 'pan',
    cursor: 'grab',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: true,
    shortcutMode: 'pan',
  },
  'pan.moving': {
    kind: 'pan',
    cursor: 'grabbing',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'pan',
  },
  'marquee.pending': {
    kind: 'marquee',
    cursor: 'crosshair',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
  'marquee.moving': {
    kind: 'marquee',
    cursor: 'crosshair',
    slotVisualsVisible: false,
    slotHitAreasActive: false,
    hoverTargets: { ...DEFAULT_HOVER_TARGETS },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
  'slotDrag.pending': {
    kind: 'slot-drag',
    cursor: 'crosshair',
    slotVisualsVisible: true,
    slotHitAreasActive: false,
    hoverTargets: { node: false, link: false, slot: true },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
  'slotDrag.moving': {
    kind: 'slot-drag',
    cursor: 'crosshair',
    slotVisualsVisible: true,
    slotHitAreasActive: false,
    hoverTargets: { node: false, link: false, slot: true },
    clearsSelectionOnPanPointerUp: false,
    shortcutMode: 'none',
  },
}

function areNumberSetsEqual(left: Set<number>, right: Set<number>) {
  if (left.size !== right.size) {
    return false
  }

  for (const value of left) {
    if (!right.has(value)) {
      return false
    }
  }

  return true
}

function createInitialContext(): EditorInteractionContext {
  return {
    nodeDrag: null,
    pan: null,
    marquee: null,
    slotDrag: null,
    spacePressed: false,
    selectedNodes: new Set<number>(),
    selectedNode: null,
    selectedLink: null,
    hoveredNode: null,
    hoveredLink: null,
    hoveredSlot: null,
  }
}

function getEditorMachineStateKey(state: EditorInteractionState): EditorMachineStateKey {
  const value = state.value
  if (value === 'idle') {
    return 'idle'
  }
  if (typeof value === 'object' && value !== null) {
    if ('nodeDrag' in value) {
      return `nodeDrag.${value.nodeDrag}` as EditorMachineStateKey
    }
    if ('pan' in value) {
      return `pan.${value.pan}` as EditorMachineStateKey
    }
    if ('marquee' in value) {
      return `marquee.${value.marquee}` as EditorMachineStateKey
    }
    if ('slotDrag' in value) {
      return `slotDrag.${value.slotDrag}` as EditorMachineStateKey
    }
  }

  return 'idle'
}

function getResolvedMachineUiPolicy(state: EditorInteractionState) {
  const key = getEditorMachineStateKey(state)
  const policy = INTERACTION_UI_BY_STATE_KEY[key]

  return {
    ...policy,
    cursor: policy.kind === 'idle' && state.context.spacePressed ? 'grab' : policy.cursor,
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
    pressSpace: assign(() => ({ spacePressed: true })),
    releaseSpace: assign(() => ({ spacePressed: false })),
    setNodeSelection: assign(({ event }) => {
      if (event.type !== 'set.nodeSelection') {
        return {}
      }

      return {
        selectedNodes: new Set(event.nodeIndexes),
        selectedNode: event.selectedNode,
        selectedLink: null,
      }
    }),
    setLinkSelection: assign(({ event }) => {
      if (event.type !== 'set.linkSelection') {
        return {}
      }

      return {
        selectedNodes: new Set<number>(),
        selectedNode: null,
        selectedLink: event.selectedLink,
      }
    }),
    clearSelection: assign(() => ({
      selectedNodes: new Set<number>(),
      selectedNode: null,
      selectedLink: null,
    })),
    setHoveredNode: assign(({ event }) => {
      if (event.type !== 'set.hoveredNode') {
        return {}
      }

      return { hoveredNode: event.index }
    }),
    setHoveredLink: assign(({ event }) => {
      if (event.type !== 'set.hoveredLink') {
        return {}
      }

      return { hoveredLink: event.index }
    }),
    setHoveredSlot: assign(({ event }) => {
      if (event.type !== 'set.hoveredSlot') {
        return {}
      }

      return { hoveredSlot: event.slot }
    }),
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
    'press.space': {
      actions: 'pressSpace',
    },
    'release.space': {
      actions: 'releaseSpace',
    },
    'set.nodeSelection': {
      actions: 'setNodeSelection',
    },
    'set.linkSelection': {
      actions: 'setLinkSelection',
    },
    'clear.selection': {
      actions: 'clearSelection',
    },
    'set.hoveredNode': {
      actions: 'setHoveredNode',
    },
    'set.hoveredLink': {
      actions: 'setHoveredLink',
    },
    'set.hoveredSlot': {
      actions: 'setHoveredSlot',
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
    pan: PanState
    marquee: MarqueeState
  },
): StagePointerStartResult {
  const candidates = actor.getSnapshot().context.spacePressed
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

export function resolveInteraction(state: EditorInteractionState): ResolvedEditorInteraction {
  const policy = getResolvedMachineUiPolicy(state)

  switch (policy.kind) {
    case 'slot-drag':
      return state.context.slotDrag ? { kind: 'slot-drag', slotDrag: state.context.slotDrag } : { kind: 'idle' }
    case 'node-drag':
      return state.context.nodeDrag ? { kind: 'node-drag', drag: state.context.nodeDrag } : { kind: 'idle' }
    case 'pan':
      return state.context.pan ? { kind: 'pan', pan: state.context.pan } : { kind: 'idle' }
    case 'marquee':
      return state.context.marquee ? { kind: 'marquee', marquee: state.context.marquee } : { kind: 'idle' }
    case 'idle':
      return { kind: 'idle' }
  }
}

export function matchInteraction<T>(
  state: EditorInteractionState,
  handlers: {
    idle: () => T
    'node-drag': (drag: NodeDragState) => T
    pan: (pan: PanState) => T
    marquee: (marquee: MarqueeState) => T
    'slot-drag': (slotDrag: SlotDragState) => T
  },
) {
  const interaction = resolveInteraction(state)

  switch (interaction.kind) {
    case 'node-drag':
      return handlers['node-drag'](interaction.drag)
    case 'pan':
      return handlers.pan(interaction.pan)
    case 'marquee':
      return handlers.marquee(interaction.marquee)
    case 'slot-drag':
      return handlers['slot-drag'](interaction.slotDrag)
    case 'idle':
      return handlers.idle()
  }
}

export function getInteractionKind(state: EditorInteractionState): EditorInteractionKind {
  return getResolvedMachineUiPolicy(state).kind
}

export function getNodeDragState(state: EditorInteractionState) {
  const interaction = resolveInteraction(state)
  return interaction.kind === 'node-drag' ? interaction.drag : null
}

export function getPanState(state: EditorInteractionState) {
  const interaction = resolveInteraction(state)
  return interaction.kind === 'pan' ? interaction.pan : null
}

export function getMarqueeState(state: EditorInteractionState) {
  const interaction = resolveInteraction(state)
  return interaction.kind === 'marquee' ? interaction.marquee : null
}

export function getSlotDragState(state: EditorInteractionState) {
  const interaction = resolveInteraction(state)
  return interaction.kind === 'slot-drag' ? interaction.slotDrag : null
}

export function canHoverInteractionTarget(state: EditorInteractionState, target: EditorHoverTarget) {
  return getResolvedMachineUiPolicy(state).hoverTargets[target]
}

export function getNodeSlotInteractivity(state: EditorInteractionState, slotsActive: boolean) {
  const ui = getResolvedMachineUiPolicy(state)
  return {
    slotsVisible: slotsActive && ui.slotVisualsVisible,
    slotHitAreasActive: slotsActive && ui.slotHitAreasActive,
  }
}

export function resolveInteractionUiState(state: EditorInteractionState): EditorInteractionUiState {
  const { cursor, slotVisualsVisible, slotHitAreasActive, hoverTargets } = getResolvedMachineUiPolicy(state)
  return { cursor, slotVisualsVisible, slotHitAreasActive, hoverTargets }
}

export function shouldClearSelectionOnStagePointerDown(startedInteraction: StagePointerStartResult, shiftKey: boolean) {
  return startedInteraction === 'marquee' && !shiftKey
}

export function shouldClearSelectionOnPanPointerUp(state: EditorInteractionState) {
  return getResolvedMachineUiPolicy(state).clearsSelectionOnPanPointerUp && !state.context.spacePressed
}

export function setSpacePressed(actor: EditorInteractionActor, value: boolean) {
  actor.send({ type: value ? 'press.space' : 'release.space' })
}

export function isSpacePressed(state: EditorInteractionState) {
  return state.context.spacePressed
}

export function getCursorForInteractionState(state: EditorInteractionState) {
  return getResolvedMachineUiPolicy(state).cursor
}

export function isShortcutAllowedForInteraction(state: EditorInteractionState, shortcutId: string) {
  const shortcutMode = getResolvedMachineUiPolicy(state).shortcutMode
  if (shortcutMode === 'all') {
    return true
  }
  if (shortcutMode === 'pan') {
    return shortcutId === 'pan'
  }

  return false
}

export function setNodeSelection(
  actor: EditorInteractionActor,
  nodeIndexes: Iterable<number>,
  selectedNode: number | null,
) {
  actor.send({ type: 'set.nodeSelection', nodeIndexes, selectedNode })
}

export function setLinkSelection(actor: EditorInteractionActor, selectedLink: number | null) {
  actor.send({ type: 'set.linkSelection', selectedLink })
}

export function clearSelection(actor: EditorInteractionActor) {
  actor.send({ type: 'clear.selection' })
}

export function setHoveredNode(actor: EditorInteractionActor, index: number | null) {
  actor.send({ type: 'set.hoveredNode', index })
}

export function setHoveredLink(actor: EditorInteractionActor, index: number | null) {
  actor.send({ type: 'set.hoveredLink', index })
}

export function setHoveredSlot(actor: EditorInteractionActor, slot: HoveredSlotLike | null) {
  actor.send({ type: 'set.hoveredSlot', slot })
}

export function updateHoveredNode(
  actor: EditorInteractionActor,
  state: EditorInteractionState,
  index: number | null,
) {
  if (index !== null && !canHoverInteractionTarget(state, 'node')) {
    return false
  }
  if (state.context.hoveredNode === index) {
    return false
  }

  actor.send({ type: 'set.hoveredNode', index })
  return true
}

export function updateHoveredLink(
  actor: EditorInteractionActor,
  state: EditorInteractionState,
  index: number | null,
) {
  if (index !== null && !canHoverInteractionTarget(state, 'link')) {
    return false
  }
  if (state.context.hoveredLink === index) {
    return false
  }

  actor.send({ type: 'set.hoveredLink', index })
  return true
}

export function updateHoveredSlot(
  actor: EditorInteractionActor,
  state: EditorInteractionState,
  slot: HoveredSlotLike | null,
) {
  if (slot !== null && !canHoverInteractionTarget(state, 'slot')) {
    return false
  }
  if (isSameHoveredSlot(state.context.hoveredSlot, slot)) {
    return false
  }

  actor.send({ type: 'set.hoveredSlot', slot })
  return true
}

export function clearHoverState(actor: EditorInteractionActor) {
  actor.send({ type: 'set.hoveredSlot', slot: null })
  actor.send({ type: 'set.hoveredNode', index: null })
  actor.send({ type: 'set.hoveredLink', index: null })
}

export function getSelectedNodeSet(state: EditorInteractionState) {
  return new Set(state.context.selectedNodes)
}

export function getResolvedSelectedNodeSet(state: EditorInteractionState) {
  if (state.context.selectedNodes.size) {
    return new Set(state.context.selectedNodes)
  }

  if (state.context.selectedNode !== null) {
    return new Set<number>([state.context.selectedNode])
  }

  return new Set<number>()
}

export function getSelectedNode(state: EditorInteractionState) {
  return state.context.selectedNode
}

export function getSelectedLink(state: EditorInteractionState) {
  return state.context.selectedLink
}

export function getHoveredNode(state: EditorInteractionState) {
  return state.context.hoveredNode
}

export function getHoveredLink(state: EditorInteractionState) {
  return state.context.hoveredLink
}

export function getHoveredSlot(state: EditorInteractionState) {
  return state.context.hoveredSlot
}

export function isHoveredSlotOnNode(state: EditorInteractionState, nodeIndex: number) {
  return state.context.hoveredSlot?.nodeIndex === nodeIndex
}

export function clearHoveredSlotForNode(
  actor: EditorInteractionActor,
  state: EditorInteractionState,
  nodeIndex: number,
) {
  if (!isHoveredSlotOnNode(state, nodeIndex)) {
    return false
  }

  return updateHoveredSlot(actor, state, null)
}

export function getInteractionTransitionEffects(
  previous: EditorInteractionState,
  next: EditorInteractionState,
  links: GraphLinkTuple[],
): InteractionTransitionEffects {
  const previousUi = resolveInteractionUiState(previous)
  const nextUi = resolveInteractionUiState(next)
  const selectionChanged = !areNumberSetsEqual(
    getSelectedNodeSet(previous),
    getSelectedNodeSet(next),
  ) || getSelectedLink(previous) !== getSelectedLink(next)
  const hoveredNodeChanged = getHoveredNode(previous) !== getHoveredNode(next)
  const hoveredLinkChanged = getHoveredLink(previous) !== getHoveredLink(next)
  const hoveredSlotChanged = !isSameHoveredSlot(
    getHoveredSlot(previous),
    getHoveredSlot(next),
  )
  const slotCapabilityChanged =
    previousUi.slotVisualsVisible !== nextUi.slotVisualsVisible ||
    previousUi.slotHitAreasActive !== nextUi.slotHitAreasActive

  const redrawNodeIndexes = new Set<number>()
  const previousHoveredSlotNode = getHoveredSlot(previous)?.nodeIndex ?? null
  const nextHoveredSlotNode = getHoveredSlot(next)?.nodeIndex ?? null
  const previousHoveredNode = getHoveredNode(previous)
  const nextHoveredNode = getHoveredNode(next)

  if (previousHoveredSlotNode !== null) redrawNodeIndexes.add(previousHoveredSlotNode)
  if (nextHoveredSlotNode !== null) redrawNodeIndexes.add(nextHoveredSlotNode)
  if (previousHoveredNode !== null) redrawNodeIndexes.add(previousHoveredNode)
  if (nextHoveredNode !== null) redrawNodeIndexes.add(nextHoveredNode)

  for (const nodeIndex of getSelectedNodeSet(previous)) redrawNodeIndexes.add(nodeIndex)
  for (const nodeIndex of getSelectedNodeSet(next)) redrawNodeIndexes.add(nodeIndex)

  if (hoveredLinkChanged) {
    for (const nodeIndex of getAffectedNodeIndexesForHoveredLinkChange(
      getHoveredLink(previous),
      getHoveredLink(next),
      links,
    )) {
      redrawNodeIndexes.add(nodeIndex)
    }
  }

  return {
    cursorChanged: previousUi.cursor !== nextUi.cursor,
    shouldRefreshHighlights: selectionChanged || hoveredLinkChanged || hoveredNodeChanged,
    redrawNodeIndexes:
      slotCapabilityChanged || hoveredSlotChanged || hoveredNodeChanged || selectionChanged
        ? redrawNodeIndexes
        : new Set<number>(),
    hoveredSlotCursorNode: nextHoveredSlotNode,
  }
}
