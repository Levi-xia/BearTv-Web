<template>
  <div class="bear-panel flex flex-col items-center justify-center gap-3 p-10 text-center text-ui-muted">
    <div class="flex h-14 w-14 items-center justify-center rounded-card bg-ui-accent/10 text-ui-accent">
      <AppIcon :name="icon" :size="28" />
    </div>
    <div class="space-y-1">
      <p class="text-base font-extrabold text-ui-text">{{ title }}</p>
      <p class="text-sm leading-6 text-ui-muted"><slot /></p>
    </div>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  icon: { type: String, default: 'film' },
  title: { type: String, default: '暂无内容' },
})
</script>
