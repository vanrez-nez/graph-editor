<script setup lang="ts">
import { useUIStore } from '../stores/ui'
import { BaseButton } from './ui'

const ui = useUIStore()

function onSave() { ui.resolveConfirmation('save') }
function onDiscard() { ui.resolveConfirmation('discard') }
function onCancel() { ui.resolveConfirmation('cancel') }
</script>

<template>
  <div v-if="ui.confirmModalOpen" class="confirm-backdrop" @click.self="onCancel" @keydown.escape="onCancel" tabindex="-1">
    <div class="confirm-panel" @click.stop>
      <div class="confirm-header">
        <h2>Unsaved Changes</h2>
        <BaseButton icon variant="ghost" class="confirm-close" aria-label="Close" @click="onCancel">&#10005;</BaseButton>
      </div>
      <div class="confirm-body">
        <p>{{ ui.pendingAction?.message }}</p>
      </div>
      <div class="confirm-footer">
        <BaseButton variant="ghost" @click="onCancel">Cancel</BaseButton>
        <BaseButton variant="critical" @click="onDiscard">Discard</BaseButton>
        <BaseButton variant="success" @click="onSave">Save</BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--modal-backdrop-strong);
}

.confirm-panel {
  width: 380px;
  max-width: calc(100vw - 2rem);
  display: flex;
  flex-direction: column;
  background: var(--color-panel-bg);
  backdrop-filter: blur(18px);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-xl);
  overflow: hidden;
}

.confirm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem;
  border-bottom: 1px solid var(--color-divider);
}

.confirm-header h2 {
  font-size: 0.95rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-accent);
}

.confirm-close {
  width: 2rem;
  height: 2rem;
  padding: 0;
  font-size: 1.2rem;
  color: var(--color-text-muted);
  border-radius: var(--radius-sm);
}

.confirm-body {
  padding: 1rem;
  color: var(--color-text-bright);
  font-size: 0.9rem;
  line-height: 1.5;
}

.confirm-body p {
  margin: 0;
}

.confirm-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--color-divider);
}
</style>
