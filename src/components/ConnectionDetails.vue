<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { createElement, Trash2, ArrowLeft } from 'lucide'
import { useGraphStore } from '../stores/graph'
import { useUIStore } from '../stores/ui'
import { BaseButton, BaseInput } from './ui'
import type { GraphEditor } from '../graph/editor'
import LinkChain from './LinkChain.vue'

const graph = useGraphStore()
const ui = useUIStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!

const store = computed(() => graph.graphStoreInstance)
const linkIndex = computed(() => store.value.selectedLink!)
const link = computed(() => store.value.links[linkIndex.value])
const fromNode = computed(() => store.value.nodes[link.value[0]])
const toNode = computed(() => store.value.nodes[link.value[2]])
const relationLabel = computed(() => store.value.getRelationLabel(link.value[1]))
const relationColor = computed(() => store.value.getRelationColor(link.value[1]))

const relationInput = ref(relationLabel.value)
const relationInvalid = ref(false)

const relationOptions = computed(() => store.value.relationTypes.map(([label]) => label))
const showBack = computed(() => ui.connectionSourceNode !== null)

function onRelationInput() {
  const value = relationInput.value.trim()
  if (!value) {
    relationInvalid.value = true
    return
  }
  relationInvalid.value = false
  if (editor.value) graph.updateRelation(linkIndex.value, value, editor.value)
}

function backToNode() {
  if (ui.connectionSourceNode !== null && ui.connectionSourceNode < store.value.nodes.length) {
    store.value.setNodeSelection(ui.connectionSourceNode)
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
</script>

<template>
  <section class="panel">
    <div class="panel-header">
      <BaseButton v-if="showBack" class="back-btn" @click="backToNode"><span v-html="arrowHtml" /></BaseButton>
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
        <BaseInput id="selection-relation" list="relation-options" autocomplete="off"
          v-model="relationInput" :invalid="relationInvalid" @input="onRelationInput" />
        <datalist id="relation-options">
          <option v-for="opt in relationOptions" :key="opt" :value="opt" />
        </datalist>
        <BaseButton class="remove-btn" @click="removeLink"><span v-html="trashHtml" /></BaseButton>
      </div>
    </div>
  </section>
</template>
