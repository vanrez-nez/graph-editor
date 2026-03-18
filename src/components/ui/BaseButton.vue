<script setup lang="ts">
withDefaults(defineProps<{
  disabled?: boolean
  ariaLabel?: string
  type?: 'button' | 'submit' | 'reset'
  icon?: boolean
  size?: 'small' | 'normal' | 'large'
  variant?: 'normal' | 'ghost' | 'warning' | 'critical' | 'success'
}>(), {
  size: 'normal',
  variant: 'normal',
})
</script>

<template>
  <button
    :type="type ?? 'button'"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :class="[
      icon && 'btn--icon',
      size !== 'normal' && `btn--${size}`,
      variant !== 'normal' && `btn--${variant}`,
    ]"
  >
    <slot />
  </button>
</template>

<style scoped>
/* ── Icon ── */
.btn--icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

/* ── Sizes ── */
.btn--small {
  padding: 0.3rem 0.5rem;
  font-size: 0.8rem;
}

.btn--large {
  padding: 0.65rem 1rem;
  font-size: 1rem;
}

/* ── Ghost ── */
.btn--ghost {
  border: none;
  background: none;
  color: var(--color-text-muted);
}

.btn--ghost:hover {
  border: none;
  background: none;
  color: var(--color-text-bright);
}

/* ── Warning ── */
.btn--warning {
  border: 1px solid var(--btn-warning-color);
  background: var(--btn-warning-hover-bg);
  color: var(--btn-warning-color);
}

.btn--warning:hover {
  background: var(--btn-warning-hover-fill);
}

/* ── Critical ── */
.btn--critical {
  border: 1px solid var(--btn-critical-color);
  background: var(--btn-critical-hover-bg);
  color: var(--btn-critical-color);
}

.btn--critical:hover {
  background: var(--btn-critical-hover-fill);
}

/* ── Success ── */
.btn--success {
  border: 1px solid var(--btn-success-color);
  background: var(--btn-success-hover-bg);
  color: var(--btn-success-color);
}

.btn--success:hover {
  background: var(--btn-success-hover-fill);
}
</style>
