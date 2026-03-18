<script setup lang="ts">
defineProps<{
  fromLabel: string
  relationLabel: string
  relationColor: string
  toLabel: string
  fromSlotted?: boolean
  relSlotted?: boolean
  toSlotted?: boolean
  fromClass?: string
  toClass?: string
}>()
</script>

<template>
  <div class="link-chain">
    <span class="link-box" :class="[fromClass ?? 'link-box--entity', { 'link-box--slotted': fromSlotted }]"
      :style="fromSlotted ? { '--slot-color': relationColor } as any : undefined">
      {{ fromLabel }}
    </span>
    <span class="link-wire"></span>
    <span class="link-box link-box--rel" :class="{ 'link-box--slotted': relSlotted }"
      :style="{ color: relationColor, '--slot-color': relationColor, borderColor: relationColor + '55' } as any">
      {{ relationLabel }}
    </span>
    <span class="link-wire"></span>
    <span class="link-box" :class="[toClass ?? 'link-box--entity', { 'link-box--slotted': toSlotted }]"
      :style="toSlotted ? { '--slot-color': relationColor } as any : undefined">
      {{ toLabel }}
    </span>
  </div>
</template>

<style scoped>
.link-chain {
  display: contents;
}

.link-box {
  min-width: 0;
  padding: 0.3rem 0.45rem;
  font-size: 0.78rem;
  line-height: 1.3;
  border: 1px solid var(--border-input);
  background: var(--color-link-chain-bg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
}

.link-box--self {
  color: var(--color-text-muted);
}

.link-box--rel {
  font-size: 0.72rem;
  letter-spacing: 0.02em;
}

.link-box--entity {
  color: var(--color-link-label);
}

.link-box--slotted {
  position: relative;
  padding-left: calc(0.45rem + 5px);
}

.link-box--slotted::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 50%;
  width: 10px;
  height: 10px;
  transform: translateY(-50%);
  border-radius: 50%;
  border: 1.5px solid var(--slot-color, var(--border-hover));
  background: var(--color-surface);
  z-index: 1;
}

.link-box--slotted::after {
  content: '';
  position: absolute;
  left: -2px;
  top: 50%;
  width: 4px;
  height: 4px;
  transform: translateY(-50%);
  border-radius: 50%;
  background: var(--slot-color, var(--color-text-dim));
  z-index: 2;
}

.link-wire {
  align-self: center;
  height: 1px;
  background: var(--border-input);
}
</style>
