export type ModifierKey = 'mod' | 'shift' | 'alt'

export interface ShortcutDescriptor {
  id: string
  code: string | string[]
  modifiers: ModifierKey[]
  mode: 'press' | 'hold'
  label: string
  displayKey: string
  category: 'edit' | 'view' | 'navigation' | 'selection'
  bypassInputGuard?: boolean
}

export interface ShortcutActions {
  [id: string]: {
    onPress?: () => void
    onHold?: () => void
    onRelease?: () => void
  }
}
