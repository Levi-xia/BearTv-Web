<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-md" @click.self="handleBackdropClick">
      <div class="bear-panel max-h-[90vh] w-full max-w-4xl overflow-hidden p-0">
        <div class="flex items-center justify-between border-b border-white/[0.09] px-5 py-4 sm:px-6">
          <h2 class="text-lg font-extrabold tracking-wide text-ui-text">{{ title }}</h2>
          <button
            v-if="closeable"
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-full text-ui-muted transition hover:bg-white/[0.075] hover:text-ui-text"
            aria-label="关闭"
            @click="$emit('close')"
          >
            <AppIcon name="close" :size="19" />
          </button>
        </div>
        <div class="max-h-[calc(90vh-5.25rem)] overflow-auto bear-scrollbar p-5 sm:p-6">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  closeable: { type: Boolean, default: true },
})

const emit = defineEmits(['close'])

function handleBackdropClick() {
  if (props.closeable) emit('close')
}
</script>
