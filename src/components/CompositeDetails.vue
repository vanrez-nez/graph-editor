<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { useGraphStore } from '../stores/graph'
import { GRAPH_LAYOUT_ALGORITHMS, getGraphLayoutAlgorithm, type GraphLayoutAlgorithmId } from '../graph/layout'
import { BaseButton, BaseSelect } from './ui'
import type { GraphEditor } from '../graph/editor'

const graph = useGraphStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const selectedLayoutId = ref<GraphLayoutAlgorithmId>('layered')

const selectedLayout = computed(() => getGraphLayoutAlgorithm(selectedLayoutId.value))
const hasSelection = computed(() => (editor.value?.getSelectedNodeSet().size ?? 0) > 1)

function applyLayout() {
  if (!editor.value) {
    return
  }

  if (editor.value.sliceActive) {
    editor.value.applySliceLayout(selectedLayoutId.value, editor.value.getSelectedNodeSet())
    return
  }

  graph.applyLayout(selectedLayoutId.value, editor.value, editor.value.getSelectedNodeSet())
}

function openSlice() {
  if (!editor.value) {
    return
  }

  editor.value.openSlice([...editor.value.getSelectedNodeSet()])
}
</script>

<template>
  <section class="panel">
    <h2>Slice</h2>
    <p class="layout-description">Focus the current selection and its direct connections in an isolated preview.</p>
    <BaseButton :disabled="!editor" @click="openSlice">Open Slice</BaseButton>
    <div class="menu-divider"></div>
    <h2>Layout</h2>
    <div class="field">
      <label for="layout-algorithm">Algorithm</label>
      <BaseSelect id="layout-algorithm" v-model="selectedLayoutId">
        <option v-for="algorithm in GRAPH_LAYOUT_ALGORITHMS" :key="algorithm.id" :value="algorithm.id">
          {{ algorithm.label }}
        </option>
      </BaseSelect>
    </div>
    <p class="layout-description">{{ selectedLayout.description }}</p>
    <BaseButton :disabled="!hasSelection" @click="applyLayout">Apply</BaseButton>
  </section>
</template>

<style scoped>
@import '../styles/panel.css';

.layout-description {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.86rem;
  line-height: 1.45;
}
</style>
