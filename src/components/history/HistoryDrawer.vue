<template>
  <div>
    <div class="mb-4 flex items-center justify-end">
      <BearButton variant="soft" class="h-9 px-3 text-xs" @click="$emit('clear')">清空</BearButton>
    </div>
    <div v-if="items.length" class="space-y-3">
      <div
        v-for="item in items"
        :key="`${item.sourceId}-${item.id}`"
        class="flex items-center gap-2 rounded-3xl bg-white/70 p-3 transition hover:bg-white"
      >
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center gap-3 text-left"
          :aria-label="`继续观看 ${item.title}`"
          @click="$emit('open', item)"
        >
          <div class="h-14 w-10 shrink-0 overflow-hidden rounded-2xl bg-honey/60">
            <img v-if="item.cover" :src="item.cover" class="h-full w-full object-cover" alt="" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-black text-brown">{{ item.title }}</p>
            <p class="truncate text-xs font-bold text-brown-soft">
              <span>{{ item.sourceName || '未知资源' }}</span><span v-if="item.episodeTitle"> · {{ item.episodeTitle }}</span>
            </p>
            <div v-if="progressPercent(item) > 0" class="mt-2 h-1.5 overflow-hidden rounded-full bg-[#ffe7b8]">
              <div class="h-full rounded-full bg-honey-deep" :style="{ width: `${progressPercent(item)}%` }" />
            </div>
            <p v-if="item.currentTime" class="mt-1 text-[10px] font-bold text-brown-soft">
              已看 {{ formatTime(item.currentTime) }}{{ item.duration ? ` / ${formatTime(item.duration)}` : '' }}
            </p>
          </div>
        </button>
        <button
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#c47d2c]/30 bg-white/80 text-brown-soft transition hover:border-[#b84f4f] hover:text-[#b84f4f]"
          :aria-label="`删除 ${item.title} 的观看记录`"
          title="删除这条记录"
          @click="$emit('remove', item)"
        >
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>
    <p v-else class="rounded-3xl bg-white/60 p-4 text-sm text-brown-soft">还没有观看记录。</p>
  </div>
</template>

<script setup>
import BearButton from '@/components/common/BearButton.vue'

defineProps({
  items: { type: Array, default: () => [] },
})

defineEmits(['open', 'clear', 'remove'])

function progressPercent(item) {
  if (!item.duration || !item.currentTime) return 0
  return Math.min(100, Math.max(0, Math.round((item.currentTime / item.duration) * 100)))
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const minutes = Math.floor(total / 60)
  const secs = total % 60
  return `${minutes}:${String(secs).padStart(2, '0')}`
}
</script>
