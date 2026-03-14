<template>
  <div class="floating-widget">
    <slot />
  </div>
</template>

<style scoped>
.floating-widget {
  backdrop-filter: blur(18px);
  background: var(--color-glass-bg);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-lg);
  padding: var(--space-xs);
  pointer-events: auto;
}
</style>
