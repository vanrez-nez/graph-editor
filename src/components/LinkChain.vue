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
