<script setup lang="ts">
import { useUIStore } from '../stores/ui'

const ui = useUIStore()
</script>

<template>
  <div v-if="ui.blockingOverlay" class="loading-backdrop" aria-live="polite" aria-busy="true">
    <div class="loading-panel">
      <div class="loading-spinner" aria-hidden="true"></div>
      <h2>{{ ui.blockingOverlay.title }}</h2>
      <p>{{ ui.blockingOverlay.message }}</p>
    </div>
  </div>
</template>

<style scoped>
.loading-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--modal-backdrop-strong) 88%, #04070b);
  backdrop-filter: blur(6px);
}

.loading-panel {
  width: min(24rem, calc(100vw - 2rem));
  padding: 1.4rem;
  display: grid;
  gap: 0.75rem;
  justify-items: center;
  text-align: center;
  background: var(--color-panel-bg);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-xl);
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.35);
}

.loading-spinner {
  width: 2.5rem;
  height: 2.5rem;
  display: block;
  border-radius: 999px;
  background:
    conic-gradient(
      from 0deg,
      var(--color-accent) 0deg 70deg,
      rgba(123, 208, 255, 0.18) 70deg 360deg
    );
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  transform-origin: center;
  will-change: transform;
  animation: loading-spin 0.9s linear infinite;
}

.loading-panel h2 {
  margin: 0;
  font-size: 1rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.loading-panel p {
  margin: 0;
  color: var(--color-text-muted);
  line-height: 1.5;
}

@keyframes loading-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
