<script setup lang="ts">
import { computed } from 'vue'
import { useGraphStore } from '../stores/graph'
import { BaseInput, BaseTextarea } from './ui'

const graph = useGraphStore()

const docName = computed({
  get: () => graph.graphStoreInstance.name,
  set: (val: string) => graph.setName(val),
})

const docDescription = computed({
  get: () => graph.graphStoreInstance.description,
  set: (val: string) => graph.setDescription(val),
})

const snapEnabled = computed({
  get: () => graph.getStore().snapEnabled,
  set: (val: boolean) => graph.setSnap(val, graph.getStore().snapSize),
})

const snapSize = computed({
  get: () => graph.getStore().snapSize,
  set: (val: number) => graph.setSnap(graph.getStore().snapEnabled, val),
})
</script>

<template>
  <section class="panel">
    <h2>Document</h2>
    <div class="field">
      <label for="doc-name">Name</label>
      <BaseInput id="doc-name" placeholder="Untitled" v-model="docName" />
    </div>
    <div class="field">
      <label for="doc-description">Description</label>
      <BaseTextarea id="doc-description" rows="3" placeholder="Add a description…" v-model="docDescription" />
    </div>
    <div class="menu-divider"></div>
    <h2>Settings</h2>
    <label class="snap-row">
      <BaseInput type="checkbox" v-model="snapEnabled" /> Snap to grid
    </label>
    <div class="snap-size">
      <label>Grid size</label>
      <BaseInput type="number" min="1" step="1" v-model.number="snapSize" />
    </div>
  </section>
</template>

<style scoped>
@import '../styles/panel.css';

.snap-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0.75rem;
  font-size: 0.88rem;
  white-space: nowrap;
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.snap-row:hover {
  background: var(--color-hover-bg);
}

.snap-row input[type='checkbox'] {
  appearance: none;
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  background: var(--color-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  cursor: pointer;
  position: relative;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.snap-row input[type='checkbox']:hover {
  border-color: var(--border-hover);
}

.snap-row input[type='checkbox']:checked {
  background: var(--color-accent);
  border-color: var(--color-accent);
}

.snap-row input[type='checkbox']:checked::after {
  content: '';
  position: absolute;
  left: 3px;
  top: 1px;
  width: 5px;
  height: 8px;
  border: solid #04070b;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

.snap-row input[type='checkbox']:focus-visible {
  outline: 1px solid var(--color-accent);
  outline-offset: 1px;
}

.snap-size {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.35rem 0.75rem;
}

.snap-size label {
  font-size: var(--font-size-label);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.snap-size input[type='number'] {
  width: 72px;
  padding: 0.4rem 0.55rem;
  font-size: 0.82rem;
  border-radius: var(--radius-sm);
}
</style>
