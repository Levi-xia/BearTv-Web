<template>
  <div>
    <div class="mb-4 flex items-center justify-end">
      <BearButton variant="soft" class="h-9 px-3 text-xs" @click="$emit('clear')">清空</BearButton>
    </div>
    <div v-if="items.length" class="space-y-2.5">
      <div
        v-for="item in items"
        :key="`${item.sourceId}-${item.id}`"
        class="ui-card flex items-center gap-2 p-3 transition hover:border-white/[0.14] hover:bg-white/[0.065]"
      >
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center gap-3 text-left"
          :aria-label="`继续观看 ${item.title}`"
          @click="$emit('open', item)"
        >
          <div class="h-14 w-10 shrink-0 overflow-hidden rounded-ui bg-ui-accent/[0.15]">
            <img v-if="item.cover" :src="item.cover" class="h-full w-full object-cover" alt="" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-bold text-ui-text">{{ item.title }}</p>
            <p class="truncate text-xs font-bold text-ui-muted">
              <span>{{ item.sourceName || '未知资源' }}</span><span v-if="item.episodeTitle"> · {{ item.episodeTitle }}</span>
            </p>
            <div v-if="progressPercent(item) > 0" class="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div class="h-full rounded-full bg-gradient-to-r from-ui-accent to-ui-cyan" :style="{ width: `${progressPercent(item)}%` }" />
            </div>
            <p v-if="item.currentTime" class="mt-1 text-[10px] font-bold text-ui-muted">
              已看 {{ formatTime(item.currentTime) }}{{ item.duration ? ` / ${formatTime(item.duration)}` : '' }}
            </p>
          </div>
        </button>
        <button
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ui-muted transition hover:bg-ui-danger/10 hover:text-ui-danger"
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
    <p v-else class="ui-card p-5 text-sm text-ui-muted">还没有观看记录。</p>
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
