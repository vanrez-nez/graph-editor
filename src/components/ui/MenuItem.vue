<script setup lang="ts">
defineProps<{
  iconHtml?: string
}>()
</script>

<template>
  <button class="menu-item" type="button">
    <span v-if="iconHtml" class="menu-item-icon" v-html="iconHtml" />
    <span class="menu-item-label"><slot /></span>
  </button>
</template>

<style scoped>
.menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.45rem 0.65rem;
  border: none;
  background: none;
  border-radius: var(--radius-md);
  color: var(--color-text-muted);
  font-size: 0.85rem;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.menu-item:hover {
  background: var(--color-hover-bg);
  color: var(--color-text-bright);
}

.menu-item-icon {
  display: inline-flex;
  flex-shrink: 0;
}

.menu-item-icon :deep(svg) {
  width: 14px;
  height: 14px;
}

.menu-item-label {
  text-align: left;
}
</style>
