<script setup lang="ts">
defineProps<{
  rows?: string | number
  placeholder?: string
  id?: string
  disabled?: boolean
}>()

const model = defineModel<string>()
</script>

<template>
  <textarea
    :rows="rows"
    :id="id"
    :placeholder="placeholder"
    :disabled="disabled"
    v-model="model"
  ></textarea>
</template>
