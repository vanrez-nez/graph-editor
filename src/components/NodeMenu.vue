<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import { createElement, Layers2, Trash2 } from 'lucide'
import { useGraphStore } from '../stores/graph'
import { ContextMenu, type ContextMenuItem } from './ui'
import type { GraphEditor } from '../graph/editor'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  nodeIndex: number | null
}>()

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
}>()

const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const sliceIconHtml = createElement(Layers2).outerHTML
const trashIconHtml = createElement(Trash2).outerHTML

function closeMenu() {
  emit('update:open', false)
}

function openSlice() {
  if (editor.value && props.nodeIndex !== null) {
    editor.value.openSlice([props.nodeIndex])
  }
  closeMenu()
}

function removeNode() {
  if (editor.value && props.nodeIndex !== null) {
    graph.removeNode(editor.value)
  }
  closeMenu()
}

const items = computed<ContextMenuItem[]>(() => [
  {
    id: 'open-slice',
    label: 'Open Slice',
    iconHtml: sliceIconHtml,
    disabled: props.nodeIndex === null,
    onSelect: openSlice,
  },
  {
    id: 'node-menu-separator',
    kind: 'separator',
  },
  {
    id: 'delete-node',
    label: 'Delete Node',
    iconHtml: trashIconHtml,
    danger: true,
    disabled: props.nodeIndex === null,
    onSelect: removeNode,
  },
])
</script>

<template>
  <ContextMenu
    :open="open"
    :x="x"
    :y="y"
    :items="items"
    label="Node menu"
    @update:open="emit('update:open', $event)"
  />
</template>
