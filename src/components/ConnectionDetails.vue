<script setup lang="ts">
import { computed, ref, watch, inject, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { createElement, Trash2, ArrowLeft, Settings2 } from 'lucide'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import { BaseButton, BaseInput } from './ui'
import type { GraphEditor } from '../graph/editor'
import LinkChain from './LinkChain.vue'

const graph = useGraphStore()
const ui = useUIStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const { selectedLinkIndex } = storeToRefs(graph)

const linkIndex = computed(() => selectedLinkIndex.value!)
const link = computed(() => graph.graphStoreInstance.links[linkIndex.value])
const fromNode = computed(() => graph.graphStoreInstance.nodes[link.value[0]])
const toNode = computed(() => graph.graphStoreInstance.nodes[link.value[2]])
const relationLabel = computed(() => graph.graphStoreInstance.getRelationLabel(link.value[1]))
const relationColor = computed(() => graph.graphStoreInstance.getRelationColor(link.value[1]))

const relationOptions = computed(() => graph.graphStoreInstance.relationTypes.map(([label]) => label))
const showBack = computed(() => ui.connectionSourceNode !== null)

const relationInput = ref(relationLabel.value)
watch(relationLabel, (v) => { relationInput.value = v })

function onRelationInput() {
  const val = (relationInput.value as string).trim()
  if (!val) return
  if (editor.value) graph.updateRelation(linkIndex.value, val, editor.value)
}

function backToNode() {
  if (ui.connectionSourceNode !== null && ui.connectionSourceNode < graph.graphStoreInstance.nodes.length) {
    graph.graphStoreInstance.setNodeSelection(ui.connectionSourceNode)
    editor.value?.refreshHighlights()
    graph.clearSnapshotField()
    graph.notify()
  }
}

function removeLink() {
  if (editor.value) graph.removeLink(editor.value)
}

const trashHtml = createElement(Trash2).outerHTML
const arrowHtml = createElement(ArrowLeft).outerHTML
const settingsHtml = createElement(Settings2).outerHTML
</script>

<template>
  <section class="panel">
    <div class="panel-header">
      <BaseButton v-if="showBack" icon variant="ghost" class="back-btn" @click="backToNode"><span v-html="arrowHtml" /></BaseButton>
      <h2>Connection</h2>
    </div>
    <div class="connection-chain-display">
      <div class="link-row">
        <LinkChain
          :fromLabel="fromNode[0]" :fromClass="'link-box--entity'"
          :relationLabel="relationLabel" :relationColor="relationColor"
          :toLabel="toNode[0]" :toClass="'link-box--entity'"
          :fromSlotted="false" :relSlotted="true" :toSlotted="true"
        />
      </div>
    </div>
    <div class="field">
      <label for="selection-relation">Relation</label>
      <div class="inline-row">
        <BaseInput
          id="selection-relation"
          v-model="relationInput"
          list="relation-options"
          autocomplete="off"
          placeholder="Relation type"
          @change="onRelationInput"
        />
        <datalist id="relation-options">
          <option v-for="opt in relationOptions" :key="opt" :value="opt" />
        </datalist>
        <BaseButton icon variant="ghost" class="edit-relations-btn" title="Edit relation types" @click="ui.openRelationTypesModal()"><span v-html="settingsHtml" /></BaseButton>
        <BaseButton icon variant="ghost" class="remove-btn" @click="removeLink"><span v-html="trashHtml" /></BaseButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import '../styles/panel.css';

.panel-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.back-btn {
  padding: 0.25rem;
}

.back-btn:hover {
  color: var(--color-accent);
}

.back-btn :deep(svg) {
  width: 16px;
  height: 16px;
}

.inline-row {
  display: flex;
  gap: 0.35rem;
  align-items: center;
}

.inline-row input {
  flex: 1;
  min-width: 0;
}

.edit-relations-btn {
  padding: 0.25rem;
  color: var(--color-text-dim);
}

.edit-relations-btn:hover {
  color: var(--color-accent);
}

.edit-relations-btn :deep(svg) {
  width: 13px;
  height: 13px;
}

.remove-btn {
  padding: 0.25rem;
  color: var(--color-text-dim);
}

.remove-btn:hover {
  color: #e05a5a;
}

.remove-btn :deep(svg) {
  width: 13px;
  height: 13px;
}

.connection-chain-display {
  display: grid;
  grid-template-columns: auto 14px auto 14px 1fr;
}

.connection-chain-display .link-row {
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
}

.link-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  border: 1px solid var(--border-link-row);
  border-radius: var(--radius-lg);
  padding: 0.5rem 0.55rem;
  background: var(--color-link-row-bg);
}
</style>
