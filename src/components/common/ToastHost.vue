<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed left-1/2 top-[max(1rem,env(safe-area-inset-top))] z-[100] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2">
      <TransitionGroup name="toast">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="rounded-ui border px-4 py-2 text-sm font-semibold shadow-ui-card backdrop-blur-xl"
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
  error: 'border-ui-danger/30 bg-ui-surface/95 text-ui-danger',
  warning: 'border-ui-warning/30 bg-ui-surface/95 text-ui-warning',
  info: 'border-ui-success/25 bg-ui-surface/95 text-ui-text',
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
  transform: translateY(-8px);
}
</style>
