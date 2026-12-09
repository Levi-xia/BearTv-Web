<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[90] flex items-center justify-center bg-[#3c2518]/60 px-4 py-6 backdrop-blur-sm" @click.self="handleBackdropClick">
      <div class="bear-panel max-h-[90vh] w-full max-w-4xl overflow-hidden p-0">
        <div class="flex items-center justify-between border-b-4 border-white/60 px-5 py-4">
          <h2 class="text-lg font-black text-brown">{{ title }}</h2>
          <BearButton v-if="closeable" variant="soft" class="h-10 w-10 p-0" @click="$emit('close')">✕</BearButton>
        </div>
        <div class="max-h-[calc(90vh-5.5rem)] overflow-auto bear-scrollbar p-5">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import BearButton from './BearButton.vue'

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
