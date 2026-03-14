<script setup lang="ts">
import { useUIStore } from '../stores/ui'
import { BaseButton } from './ui'

const ui = useUIStore()
</script>

<template>
  <div class="menu-anchor" :class="{ 'sidebar-open': ui.sidebarOpen }">
    <BaseButton class="menu-trigger" aria-label="Menu" @click.stop="ui.openSidebar()">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <line x1="3" y1="4" x2="15" y2="4" />
        <line x1="3" y1="9" x2="15" y2="9" />
        <line x1="3" y1="14" x2="15" y2="14" />
      </svg>
    </BaseButton>
  </div>
</template>
