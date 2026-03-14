<script setup lang="ts">
defineProps<{
  disabled?: boolean
  ariaLabel?: string
  type?: 'button' | 'submit' | 'reset'
}>()
</script>

<template>
  <button :type="type ?? 'button'" :disabled="disabled" :aria-label="ariaLabel">
    <slot />
  </button>
</template>
