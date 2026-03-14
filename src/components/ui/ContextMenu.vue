<script setup lang="ts">
import { Teleport, onBeforeUnmount, watch } from 'vue'
import ContextMenuPanel from './ContextMenuPanel.vue'
import type { ContextMenuActionItem, ContextMenuItem } from './contextMenu'

const props = withDefaults(defineProps<{
  open: boolean
  x: number
  y: number
  items: ContextMenuItem[]
  label?: string
}>(), {
  label: 'Context menu',
})

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'select', item: ContextMenuActionItem): void
}>()

function closeMenu() {
  emit('update:open', false)
}

function handleWindowBlur() {
  closeMenu()
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      window.addEventListener('blur', handleWindowBlur)
      return
    }

    window.removeEventListener('blur', handleWindowBlur)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('blur', handleWindowBlur)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="context-menu-overlay"
      @pointerdown.self="closeMenu"
      @contextmenu.prevent.self="closeMenu"
    >
      <ContextMenuPanel
        :items="items"
        :x="x"
        :y="y"
        :label="label"
        @close-menu="closeMenu"
        @select="emit('select', $event)"
      />
    </div>
  </Teleport>
</template>

<style scoped>
.context-menu-overlay {
  position: fixed;
  inset: 0;
  z-index: 39;
}
</style>
