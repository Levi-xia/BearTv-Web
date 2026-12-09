<template>
  <button
    :type="type"
    :class="[
      'inline-flex min-h-10 items-center justify-center gap-2 rounded-ui border border-transparent bg-gradient-to-r from-ui-accent to-ui-cyan px-4 py-2 text-sm font-bold text-ui-ink shadow-glow transition duration-150 hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45',
      variant === 'soft' && 'border-white/[0.10] bg-white/[0.055] text-ui-text shadow-none hover:bg-white/[0.085]',
      variant === 'ghost' && 'bg-transparent text-ui-muted shadow-none hover:bg-white/[0.055] hover:text-ui-text',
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
