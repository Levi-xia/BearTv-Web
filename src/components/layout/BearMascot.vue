<template>
  <div :class="['relative', $attrs.class]">
    <div class="absolute inset-0 rounded-full bg-ui-accent/[0.12] blur-xl"></div>
    <img
      src="/favicon.png"
      alt="熊熊 TV"
      class="relative h-full w-full rounded-full border-2 border-ui-accent/[0.35] object-cover shadow-ui-card"
    />
  </div>
</template>

<script setup>
defineOptions({ inheritAttrs: false })
</script>
