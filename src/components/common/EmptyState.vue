<template>
  <div class="bear-panel flex flex-col items-center justify-center gap-3 p-10 text-center text-brown-soft">
    <div class="text-4xl">{{ icon }}</div>
    <div class="space-y-1">
      <p class="text-base font-black text-brown">{{ title }}</p>
      <p class="text-sm leading-6 text-brown-soft"><slot /></p>
    </div>
  </div>
</template>

<script setup>
defineProps({
  icon: { type: String, default: '🍯' },
  title: { type: String, default: '暂无内容' },
})
</script>
