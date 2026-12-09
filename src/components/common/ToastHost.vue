<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
      <TransitionGroup name="toast">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="rounded-full border-2 px-4 py-2 text-sm font-bold shadow-paw-sm"
          :class="typeClass(toast.type)"
        >
          {{ toast.message }}
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup>
import { useToast } from '@/composables/useToast'

const { toasts } = useToast()

const TYPE_CLASS = {
  error: 'border-[#b84f4f]/40 bg-[#fff0ee] text-[#b84f4f]',
  warning: 'border-[#c47d2c]/40 bg-[#fff6e6] text-[#a9754f]',
  info: 'border-white/70 bg-white/85 text-brown-soft',
}

function typeClass(type) {
  return TYPE_CLASS[type] || TYPE_CLASS.info
}
</script>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
