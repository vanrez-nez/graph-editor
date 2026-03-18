<script setup lang="ts">
defineProps<{
  tabs: string[]
  modelValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div class="tab-bar">
    <button
      v-for="tab in tabs"
      :key="tab"
      :class="['tab', { active: modelValue === tab }]"
      @click="emit('update:modelValue', tab)"
    >
      {{ tab }}
    </button>
  </div>
</template>

<style scoped>
.tab-bar {
  display: flex;
  border-bottom: 1px solid var(--color-divider);
  gap: 0.25rem;
}

.tab {
  background: none;
  border: none;
  border-bottom: 2px solid var(--color-transparent);
  padding: 0.5rem 0.75rem;
  font-size: var(--font-size-label);
  font-family: inherit;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: color var(--transition-fast), border-color var(--transition-fast);
}

.tab:hover {
  color: var(--color-text-bright);
}

.tab.active {
  color: var(--color-accent);
  border-bottom-color: var(--color-accent);
}
</style>
