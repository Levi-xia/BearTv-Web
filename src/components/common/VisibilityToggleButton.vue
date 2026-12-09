<template>
  <button
    type="button"
    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-brown-soft transition hover:bg-honey hover:text-brown focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c47d2c]"
    :aria-label="visible ? '隐藏内容' : '显示内容'"
    :title="visible ? '隐藏内容' : '显示内容'"
    @click="$emit('toggle')"
  >
    <svg
      v-if="visible"
      viewBox="0 0 24 24"
      class="h-4 w-4"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m3 3 18 18" />
      <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
      <path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c5 0 8.5 4.2 9.6 8a12.8 12.8 0 0 1-3 4.7" />
      <path d="M6.2 6.2A13 13 0 0 0 2.4 12c1.1 3.8 4.6 8 9.6 8a10.7 10.7 0 0 0 4.2-.9" />
    </svg>
    <svg
      v-else
      viewBox="0 0 24 24"
      class="h-4 w-4"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M2.4 12S5.9 4 12 4s9.6 8 9.6 8-3.5 8-9.6 8S2.4 12 2.4 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  </button>
</template>

<script setup>
defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
})

defineEmits(['toggle'])
</script>
