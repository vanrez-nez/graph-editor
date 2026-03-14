export interface ContextMenuActionItem {
  id: string
  label: string
  ariaLabel?: string
  iconHtml?: string
  shortcut?: string
  disabled?: boolean
  danger?: boolean
  checked?: boolean
  keepOpen?: boolean
  children?: ContextMenuItem[]
  onSelect?: () => void
}

export interface ContextMenuSeparatorItem {
  id: string
  kind: 'separator'
  label?: string
}

export type ContextMenuItem = ContextMenuActionItem | ContextMenuSeparatorItem

export interface ViewportRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export const CONTEXT_MENU_VIEWPORT_MARGIN = 8
export const CONTEXT_MENU_SUBMENU_GAP = 4

export function isContextMenuSeparator(item: ContextMenuItem): item is ContextMenuSeparatorItem {
  return item.kind === 'separator'
}

export function isContextMenuAction(item: ContextMenuItem): item is ContextMenuActionItem {
  return !isContextMenuSeparator(item)
}

export function getViewportRect(): ViewportRect {
  return {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
    width: window.innerWidth,
    height: window.innerHeight,
  }
}

export function clampContextMenuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewport = getViewportRect(),
) {
  const maxX = Math.max(CONTEXT_MENU_VIEWPORT_MARGIN, viewport.right - width - CONTEXT_MENU_VIEWPORT_MARGIN)
  const maxY = Math.max(CONTEXT_MENU_VIEWPORT_MARGIN, viewport.bottom - height - CONTEXT_MENU_VIEWPORT_MARGIN)

  return {
    x: Math.min(Math.max(x, CONTEXT_MENU_VIEWPORT_MARGIN), maxX),
    y: Math.min(Math.max(y, CONTEXT_MENU_VIEWPORT_MARGIN), maxY),
  }
}

export function resolveSubmenuPosition(
  anchorRect: DOMRect,
  width: number,
  height: number,
  viewport = getViewportRect(),
) {
  const availableRight = viewport.right - anchorRect.right - CONTEXT_MENU_SUBMENU_GAP - CONTEXT_MENU_VIEWPORT_MARGIN
  const availableLeft = anchorRect.left - CONTEXT_MENU_SUBMENU_GAP - CONTEXT_MENU_VIEWPORT_MARGIN
  const preferRight = availableRight >= width || availableRight >= availableLeft
  const preferredX = preferRight
    ? anchorRect.right + CONTEXT_MENU_SUBMENU_GAP
    : anchorRect.left - width - CONTEXT_MENU_SUBMENU_GAP

  return clampContextMenuPosition(preferredX, anchorRect.top, width, height, viewport)
}
