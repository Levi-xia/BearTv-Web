<template>
  <div class="mx-auto flex w-full max-w-3xl gap-3">
    <input
      :value="modelValue"
      type="text"
      class="ui-input h-14 min-w-0 flex-1 rounded-ui px-5 text-base shadow-ui-soft sm:h-16 sm:px-6 sm:text-lg"
      placeholder="搜索电影、剧集、动漫或关键词"
      @input="$emit('update:modelValue', $event.target.value)"
      @keyup.enter="$emit('search')"
    />
    <BearButton class="h-14 shrink-0 whitespace-nowrap rounded-ui px-5 text-base sm:h-16 sm:px-7" :disabled="loading" @click="$emit('search')">
      <span
        v-if="loading"
        class="h-4 w-4 animate-spin rounded-full border border-ui-ink/25 border-t-ui-ink"
      />
      <AppIcon v-else name="search" :size="18" />
      {{ loading ? '搜索中' : '搜索' }}
    </BearButton>
  </div>
</template>

<script setup>
import AppIcon from '@/components/common/AppIcon.vue'
import BearButton from '@/components/common/BearButton.vue'

defineProps({
  modelValue: { type: String, default: '' },
  loading: { type: Boolean, default: false },
})

defineEmits(['update:modelValue', 'search'])
</script>
