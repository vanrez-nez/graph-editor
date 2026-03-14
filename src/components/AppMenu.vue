<script setup lang="ts">
import { useUIStore } from '../stores/ui'
import { BaseButton } from './ui'

const ui = useUIStore()
</script>

<template>
  <div class="menu-anchor" :class="{ 'sidebar-open': ui.sidebarOpen }">
    <BaseButton icon class="menu-trigger" aria-label="Menu" @click.stop="ui.openSidebar()">
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <line x1="3" y1="4" x2="15" y2="4" />
        <line x1="3" y1="9" x2="15" y2="9" />
        <line x1="3" y1="14" x2="15" y2="14" />
      </svg>
    </BaseButton>
  </div>
</template>

<style scoped>
.menu-anchor {
  position: absolute;
  top: var(--space-lg);
  left: var(--space-lg);
  z-index: 6;
}

.menu-anchor.sidebar-open {
  display: none;
}

.menu-trigger {
  backdrop-filter: blur(18px);
  background: var(--color-glass-bg);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-lg);
  padding: var(--space-sm);
  color: var(--color-text-muted);
  cursor: pointer;
}

.menu-trigger:hover {
  border-color: var(--border-hover);
  color: var(--color-text-bright);
}
</style>
