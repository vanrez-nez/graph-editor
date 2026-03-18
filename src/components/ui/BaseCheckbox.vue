<script setup lang="ts">
import { computed } from 'vue'
import { createElement, Check } from 'lucide'

defineProps<{
  id?: string
  disabled?: boolean
}>()

const model = defineModel<boolean>({ default: false })
const checkIcon = computed(() => createElement(Check).outerHTML)
</script>

<template>
  <span class="base-checkbox" :class="{ checked: model, disabled }">
    <input
      :id="id"
      type="checkbox"
      :disabled="disabled"
      v-model="model"
    />
    <span class="base-checkbox-box" aria-hidden="true">
      <span class="base-checkbox-icon" v-html="checkIcon" />
    </span>
  </span>
</template>

<style scoped>
.base-checkbox {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}

.base-checkbox input {
  position: absolute;
  inset: 0;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.base-checkbox-box {
  width: 100%;
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--color-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  transition: border-color var(--transition-fast), background var(--transition-fast), color var(--transition-fast);
  color: var(--color-transparent);
  pointer-events: none;
}

.base-checkbox:hover .base-checkbox-box {
  border-color: var(--border-hover);
}

.base-checkbox.checked .base-checkbox-box {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--color-bg);
}

.base-checkbox input:focus-visible + .base-checkbox-box {
  outline: 1px solid var(--color-accent);
  outline-offset: 1px;
}

.base-checkbox.disabled {
  opacity: 0.5;
}

.base-checkbox.disabled input {
  cursor: not-allowed;
}

.base-checkbox-icon {
  width: 0.8rem;
  height: 0.8rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.base-checkbox-icon :deep(svg) {
  width: 0.8rem;
  height: 0.8rem;
  stroke-width: 2.5;
}
</style>
