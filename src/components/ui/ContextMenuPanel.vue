<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createElement, Check, ChevronRight } from 'lucide'
import {
  clampContextMenuPosition,
  isContextMenuAction,
  isContextMenuSeparator,
  resolveSubmenuPosition,
  type ContextMenuActionItem,
  type ContextMenuItem,
} from './contextMenu'

defineOptions({ name: 'ContextMenuPanel' })

interface ContextMenuPanelExposed {
  focusFirstItem: () => void
  focusLastItem: () => void
}

const props = defineProps<{
  items: ContextMenuItem[]
  x: number
  y: number
  label: string
  submenu?: boolean
}>()

const emit = defineEmits<{
  (event: 'close-menu'): void
  (event: 'close-submenu'): void
  (event: 'select', item: ContextMenuActionItem): void
}>()

const panelRef = ref<HTMLElement | null>(null)
const childPanelRef = ref<ContextMenuPanelExposed | null>(null)
const itemRefs = ref<Array<HTMLButtonElement | null>>([])
const panelX = ref(props.x)
const panelY = ref(props.y)
const openChildIndex = ref<number | null>(null)
const openChildAnchorRect = ref<DOMRect | null>(null)
const checkIconHtml = createElement(Check).outerHTML
const chevronIconHtml = createElement(ChevronRight).outerHTML

function setItemRef(index: number, element: HTMLButtonElement | null) {
  itemRefs.value[index] = element
}

function getFocusableIndexes() {
  return props.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => isContextMenuAction(item) && !item.disabled)
    .map(({ index }) => index)
}

function repositionPanel() {
  const element = panelRef.value
  if (!element) {
    return
  }

  const rect = element.getBoundingClientRect()
  const nextPosition = props.submenu && openChildAnchorRect.value
    ? resolveSubmenuPosition(openChildAnchorRect.value, rect.width, rect.height)
    : clampContextMenuPosition(props.x, props.y, rect.width, rect.height)

  panelX.value = nextPosition.x
  panelY.value = nextPosition.y
}

function focusIndex(index: number | null) {
  if (index === null) {
    return
  }
  itemRefs.value[index]?.focus()
}

function focusFirstItem() {
  focusIndex(getFocusableIndexes()[0] ?? null)
}

function focusLastItem() {
  const focusable = getFocusableIndexes()
  focusIndex(focusable[focusable.length - 1] ?? null)
}

function moveFocus(currentIndex: number, direction: 1 | -1) {
  const focusable = getFocusableIndexes()
  if (!focusable.length) {
    return
  }

  const currentPosition = focusable.indexOf(currentIndex)
  const fallbackPosition = direction > 0 ? 0 : focusable.length - 1
  const nextPosition = currentPosition === -1
    ? fallbackPosition
    : (currentPosition + direction + focusable.length) % focusable.length

  focusIndex(focusable[nextPosition] ?? null)
}

function closeChildMenu() {
  openChildIndex.value = null
  openChildAnchorRect.value = null
}

function openChildMenu(index: number, target: EventTarget | null, focusChild = false) {
  const item = props.items[index]
  if (!isContextMenuAction(item) || !item.children?.length || item.disabled) {
    closeChildMenu()
    return
  }

  const element = target instanceof HTMLElement ? target : itemRefs.value[index]
  if (!element) {
    return
  }

  openChildIndex.value = index
  openChildAnchorRect.value = element.getBoundingClientRect()

  if (focusChild) {
    nextTick(() => {
      childPanelRef.value?.focusFirstItem()
    })
  }
}

function activateItem(index: number) {
  const item = props.items[index]
  if (!isContextMenuAction(item) || item.disabled) {
    return
  }

  if (item.children?.length) {
    openChildMenu(index, itemRefs.value[index], true)
    return
  }

  item.onSelect?.()
  emit('select', item)
  if (!item.keepOpen) {
    emit('close-menu')
  }
}

function handleItemFocus(index: number, event: FocusEvent) {
  const item = props.items[index]
  if (isContextMenuAction(item) && item.children?.length && !item.disabled) {
    openChildMenu(index, event.currentTarget)
    return
  }

  closeChildMenu()
}

function handleItemPointerEnter(index: number, event: PointerEvent) {
  const item = props.items[index]
  if (isContextMenuAction(item) && item.children?.length && !item.disabled) {
    openChildMenu(index, event.currentTarget)
    return
  }

  closeChildMenu()
}

function handleKeydown(index: number, event: KeyboardEvent) {
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      moveFocus(index, 1)
      break
    case 'ArrowUp':
      event.preventDefault()
      moveFocus(index, -1)
      break
    case 'Home':
      event.preventDefault()
      focusFirstItem()
      break
    case 'End':
      event.preventDefault()
      focusLastItem()
      break
    case 'ArrowRight':
      event.preventDefault()
      openChildMenu(index, event.currentTarget, true)
      break
    case 'ArrowLeft':
      if (props.submenu) {
        event.preventDefault()
        emit('close-submenu')
      }
      break
    case 'Enter':
    case ' ':
      event.preventDefault()
      activateItem(index)
      break
    case 'Escape':
      event.preventDefault()
      emit('close-menu')
      break
    case 'Tab':
      emit('close-menu')
      break
  }
}

function handleResize() {
  repositionPanel()
}

function handleCloseSubmenu() {
  const currentIndex = openChildIndex.value
  closeChildMenu()
  focusIndex(currentIndex)
}

watch(
  () => [props.x, props.y, props.items, openChildIndex.value],
  () => {
    nextTick(() => {
      repositionPanel()
    })
  },
  { deep: true },
)

onMounted(() => {
  nextTick(() => {
    repositionPanel()
    focusFirstItem()
  })

  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

defineExpose<ContextMenuPanelExposed>({
  focusFirstItem,
  focusLastItem,
})
</script>

<template>
  <div
    ref="panelRef"
    class="context-menu-panel"
    :style="{ left: `${panelX}px`, top: `${panelY}px` }"
    role="menu"
    :aria-label="label"
    @contextmenu.prevent
  >
    <template v-for="(item, index) in items" :key="item.id">
      <div
        v-if="isContextMenuSeparator(item)"
        class="context-menu-separator"
        role="separator"
        :aria-label="item.label"
      >
        <span v-if="item.label" class="context-menu-separator-label">{{ item.label }}</span>
      </div>
      <button
        v-else
        :ref="(el) => setItemRef(index, el as HTMLButtonElement | null)"
        class="context-menu-item"
        :class="{
          disabled: item.disabled,
          danger: item.danger,
          open: openChildIndex === index,
          checked: item.checked,
        }"
        type="button"
        :role="item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'"
        :aria-label="item.ariaLabel ?? item.label"
        :aria-disabled="item.disabled ? 'true' : undefined"
        :aria-checked="item.checked !== undefined ? String(!!item.checked) : undefined"
        :aria-haspopup="item.children?.length ? 'menu' : undefined"
        :aria-expanded="item.children?.length ? String(openChildIndex === index) : undefined"
        :disabled="item.disabled"
        @click="activateItem(index)"
        @focus="handleItemFocus(index, $event)"
        @pointerenter="handleItemPointerEnter(index, $event)"
        @keydown="handleKeydown(index, $event)"
      >
        <span class="context-menu-icon-slot" aria-hidden="true">
          <span v-if="item.checked" class="context-menu-check" v-html="checkIconHtml" />
          <span v-else-if="item.iconHtml" class="context-menu-item-icon" v-html="item.iconHtml" />
        </span>
        <span class="context-menu-label">{{ item.label }}</span>
        <span v-if="item.shortcut" class="context-menu-shortcut">{{ item.shortcut }}</span>
        <span
          v-if="item.children?.length"
          class="context-menu-submenu-arrow"
          aria-hidden="true"
          v-html="chevronIconHtml"
        />
      </button>
    </template>

    <ContextMenuPanel
      v-if="openChildIndex !== null && isContextMenuAction(items[openChildIndex]) && items[openChildIndex].children?.length"
      ref="childPanelRef"
      :items="items[openChildIndex].children!"
      :x="openChildAnchorRect?.right ?? panelX"
      :y="openChildAnchorRect?.top ?? panelY"
      :label="items[openChildIndex].label"
      submenu
      @close-menu="emit('close-menu')"
      @close-submenu="handleCloseSubmenu"
      @select="emit('select', $event)"
    />
  </div>
</template>

<style scoped>
.context-menu-panel {
  position: fixed;
  z-index: 40;
  min-width: 220px;
  max-width: min(320px, calc(100vw - 16px));
  padding: 0.35rem;
  display: grid;
  gap: 0.15rem;
  background: var(--context-menu-panel-bg);
  backdrop-filter: blur(18px);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-lg);
  box-shadow:
    0 18px 48px var(--shadow-elevated),
    0 0 0 1px var(--color-inset-highlight) inset;
}

.context-menu-item {
  display: grid;
  grid-template-columns: 1rem minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  min-height: 2rem;
  padding: 0.4rem 0.55rem;
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-transparent);
  color: var(--color-text-muted);
  text-align: left;
  font-size: 0.84rem;
  line-height: 1.2;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.context-menu-item:hover,
.context-menu-item:focus-visible,
.context-menu-item.open {
  background: var(--color-hover-bg);
  color: var(--color-text-bright);
  outline: none;
}

.context-menu-item.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.context-menu-item.disabled:hover,
.context-menu-item.disabled:focus-visible {
  background: var(--color-transparent);
  color: var(--color-text-muted);
}

.context-menu-item.danger {
  color: var(--color-danger-tint);
}

.context-menu-item.danger:hover,
.context-menu-item.danger:focus-visible,
.context-menu-item.danger.open {
  color: var(--color-danger-tint-bright);
  background: var(--color-danger-strong);
}

.context-menu-icon-slot {
  width: 1rem;
  height: 1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.context-menu-item-icon,
.context-menu-check,
.context-menu-submenu-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.context-menu-item-icon :deep(svg),
.context-menu-check :deep(svg),
.context-menu-submenu-arrow :deep(svg) {
  width: 0.85rem;
  height: 0.85rem;
}

.context-menu-label {
  min-width: 0;
}

.context-menu-shortcut {
  color: var(--color-text-dim);
  font-size: 0.75rem;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.context-menu-submenu-arrow {
  color: currentColor;
}

.context-menu-separator {
  min-height: 0.4rem;
  margin: 0.1rem 0;
  border-top: 1px solid var(--color-menu-separator);
  position: relative;
}

.context-menu-separator-label {
  position: absolute;
  top: -0.52rem;
  left: 0.45rem;
  padding: 0 0.3rem;
  background: var(--context-menu-panel-bg);
  color: var(--color-text-dim);
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
</style>
