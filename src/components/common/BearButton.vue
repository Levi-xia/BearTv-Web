<template>
  <button
    :type="type"
    :class="[
      'inline-flex items-center justify-center gap-2 rounded-full border-[3px] border-[#c47d2c] bg-honey px-4 py-2 font-black text-brown shadow-paw transition duration-150 hover:-translate-y-0.5 hover:bg-[#ffdb88] active:translate-y-1 active:shadow-[0_5px_0_#c47d2c,0_10px_18px_rgba(139,90,43,0.12)] disabled:cursor-not-allowed disabled:opacity-60',
      variant === 'soft' && 'bg-[#fffaf0] hover:bg-[#fff3d8]',
      variant === 'ghost' && 'bg-transparent shadow-none hover:shadow-none',
      full && 'w-full',
      $attrs.class,
    ]"
    v-bind="$attrs"
  >
    <slot />
  </button>
</template>

<script setup>
defineOptions({ inheritAttrs: false })

defineProps({
  type: { type: String, default: 'button' },
  variant: { type: String, default: 'solid' },
  full: { type: Boolean, default: false },
})
</script>
