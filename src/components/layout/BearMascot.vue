<template>
  <div :class="['relative', $attrs.class]">
    <div class="absolute inset-0 rounded-full bg-honey/40 blur-xl"></div>
    <div class="relative h-full w-full rounded-full border-[6px] border-[#c47d2c] bg-honey shadow-paw">
      <div class="absolute -left-2 top-1 h-4 w-4 rounded-full border-[5px] border-[#c47d2c] bg-honey"></div>
      <div class="absolute -right-2 top-1 h-4 w-4 rounded-full border-[5px] border-[#c47d2c] bg-honey"></div>
      <div class="absolute left-1/2 top-[30%] h-[18%] w-[18%] -translate-x-[120%] rounded-full bg-white/95"></div>
      <div class="absolute left-1/2 top-[30%] h-[18%] w-[18%] rounded-full bg-white/95"></div>
      <div class="absolute left-1/2 top-[42%] h-[7%] w-[7%] -translate-x-1/2 rounded-full bg-[#5c3a1e]"></div>
      <div class="absolute left-1/2 top-[50%] h-[16%] w-[28%] -translate-x-1/2 rounded-[999px] bg-[#fffaf0] border-[4px] border-[#c47d2c]"></div>
      <div class="absolute left-[42%] top-[46%] h-[5%] w-[5%] rounded-full bg-[#5c3a1e]"></div>
      <div class="absolute right-[42%] top-[46%] h-[5%] w-[5%] rounded-full bg-[#5c3a1e]"></div>
      <div class="absolute left-1/2 top-[61%] h-[10%] w-[2%] -translate-x-1/2 bg-[#5c3a1e]"></div>
    </div>
  </div>
</template>

<script setup>
defineOptions({ inheritAttrs: false })
</script>
