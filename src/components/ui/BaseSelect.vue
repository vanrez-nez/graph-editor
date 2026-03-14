<script setup lang="ts">
defineProps<{
  id?: string
  disabled?: boolean
  invalid?: boolean
}>()

const model = defineModel<string | number>()
</script>

<template>
  <select
    :id="id"
    :disabled="disabled"
    :class="{ invalid }"
    v-model="model"
  >
    <slot />
  </select>
</template>
