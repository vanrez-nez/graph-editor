import { onBeforeUnmount } from 'vue'
import { shortcuts } from '../shortcuts/shortcuts'
import type { ShortcutDescriptor, ShortcutActions } from '../shortcuts/types'

interface ShortcutOptions {
  isEnabled?: (shortcut: ShortcutDescriptor, event: KeyboardEvent) => boolean
}

function matchesModifiers(event: KeyboardEvent, modifiers: ShortcutDescriptor['modifiers']): boolean {
  const wantMod = modifiers.includes('mod')
  const wantShift = modifiers.includes('shift')
  const wantAlt = modifiers.includes('alt')

  const hasMod = event.metaKey || event.ctrlKey
  const hasShift = event.shiftKey
  const hasAlt = event.altKey

  return hasMod === wantMod && hasShift === wantShift && hasAlt === wantAlt
}

function matchesCode(event: KeyboardEvent, code: string | string[]): boolean {
  if (Array.isArray(code)) return code.includes(event.code)
  return event.code === code
}

function isInputFocused(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
}

function findMatch(event: KeyboardEvent): ShortcutDescriptor | undefined {
  return shortcuts.find(
    (s) => matchesCode(event, s.code) && matchesModifiers(event, s.modifiers),
  )
}

export function useShortcuts(actions: ShortcutActions, options: ShortcutOptions = {}) {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (isInputFocused(event.target)) {
      const match = findMatch(event)
      if (!match || !match.bypassInputGuard) return
    }

    const match = findMatch(event)
    if (!match) return
    if (options.isEnabled && !options.isEnabled(match, event)) return

    const handler = actions[match.id]
    if (!handler) return

    event.preventDefault()

    if (match.mode === 'hold') {
      if (!event.repeat) handler.onHold?.()
    } else {
      handler.onPress?.()
    }
  }

  const handleKeyUp = (event: KeyboardEvent) => {
    const match = shortcuts.find(
      (s) => s.mode === 'hold' && matchesCode(event, s.code),
    )
    if (!match) return

    const handler = actions[match.id]
    if (!handler) return

    handler.onRelease?.()
  }

  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('keyup', handleKeyUp)
  })

  return { shortcuts }
}
