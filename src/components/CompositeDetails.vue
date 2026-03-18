<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { useGraphStore } from '../stores/graph'
import { GRAPH_LAYOUT_ALGORITHMS, getGraphLayoutAlgorithm, type GraphLayoutAlgorithmId } from '../graph/layout'
import { useUIStore } from '../stores/ui'
import { BaseButton, BaseSelect } from './ui'
import type { GraphEditor } from '../graph/editor'
import { runBlockingOverlayTask } from '../utils'

const graph = useGraphStore()
const ui = useUIStore()
const editor = inject<Ref<GraphEditor | null>>('editor')!
const selectedLayoutId = ref<GraphLayoutAlgorithmId>('layered')

const selectedLayout = computed(() => getGraphLayoutAlgorithm(selectedLayoutId.value))
const hasSelection = computed(() => (editor.value?.getSelectedNodeSet().size ?? 0) > 1)

async function applyLayout() {
  if (!editor.value) {
    return
  }

  const ed = editor.value
  const selectedCount = ed.getSelectedNodeSet().size
  const algorithm = selectedLayout.value.label

  await runBlockingOverlayTask(
    ui,
    'Applying Layout',
    `Running ${algorithm} on ${selectedCount} selected nodes.`,
    () => {
      if (ed.sliceActive) {
        ed.applySliceLayout(selectedLayoutId.value, ed.getSelectedNodeSet())
        return
      }

      graph.applyLayout(selectedLayoutId.value, ed, ed.getSelectedNodeSet())
    },
  )
}

async function openSlice() {
  if (!editor.value) {
    return
  }

  const ed = editor.value
  const targetNodeIndexes = [...ed.getSelectedNodeSet()]
  const selectedCount = targetNodeIndexes.length

  try {
    await runBlockingOverlayTask(
      ui,
      'Opening Slice',
      `Preparing a slice preview for ${selectedCount} selected nodes.`,
      () => ed.openSliceInWorker(targetNodeIndexes),
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to open the slice.'
    window.alert(message)
  }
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
