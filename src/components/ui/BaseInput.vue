<script setup lang="ts">
defineProps<{
  type?: 'text' | 'number' | 'checkbox'
  invalid?: boolean
  placeholder?: string
  id?: string
  disabled?: boolean
  min?: string | number
  step?: string | number
  list?: string
  autocomplete?: string
}>()

const model = defineModel<string | number | boolean>()
</script>

<template>
  <input
    :type="type ?? 'text'"
    :id="id"
    :placeholder="placeholder"
    :disabled="disabled"
    :min="min"
    :step="step"
    :list="list"
    :autocomplete="autocomplete"
    :class="{ invalid }"
    v-model="model"
  />
</template>
