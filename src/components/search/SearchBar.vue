<template>
  <div class="mx-auto flex w-full max-w-3xl gap-3">
    <input
      :value="modelValue"
      type="text"
      class="h-14 min-w-0 flex-1 rounded-full border-4 border-[#c47d2c] bg-white/85 px-6 text-lg font-bold text-brown shadow-paw outline-none placeholder:text-base placeholder:text-brown-soft/60 focus:border-honey-deep sm:h-16 sm:px-7"
      placeholder="输入关键词，例如：流浪地球、熊出没、热门"
      @input="$emit('update:modelValue', $event.target.value)"
      @keyup.enter="$emit('search')"
    />
    <BearButton class="h-14 shrink-0 whitespace-nowrap px-6 text-base sm:h-16 sm:px-8" :disabled="loading" @click="$emit('search')">
      {{ loading ? '🍯 搜索中' : '🔎 搜索' }}
    </BearButton>
  </div>
</template>

<script setup>
import BearButton from '@/components/common/BearButton.vue'

defineProps({
  modelValue: { type: String, default: '' },
  loading: { type: Boolean, default: false },
})

defineEmits(['update:modelValue', 'search'])
</script>
