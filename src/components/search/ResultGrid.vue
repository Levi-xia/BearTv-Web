<template>
  <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
    <button
      v-for="(item, index) in items"
      :key="`${item.source_id || item.id}-${item.vod_id || item.id}`"
      class="group relative overflow-hidden rounded-card border border-white/[0.07] bg-ui-surface/70 text-left shadow-none transition duration-200 hover:-translate-y-1 hover:border-ui-accent/25 disabled:pointer-events-none disabled:opacity-70"
      :disabled="loadingKey === itemKey(item)"
      @click="$emit('open', item)"
    >
      <div class="aspect-[3/4] overflow-hidden bg-ui-elevated">
        <img
          v-if="item.vod_pic || item.cover"
          :src="item.vod_pic || item.cover"
          class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          :alt="item.vod_name || item.title"
          loading="lazy"
        />
        <div v-else class="flex h-full items-center justify-center text-ui-muted/70">
          <AppIcon name="film" :size="44" />
        </div>

        <div v-if="loadingKey === itemKey(item)" class="absolute inset-0 flex items-center justify-center bg-black/40">
          <span class="h-7 w-7 animate-spin rounded-full border border-white/20 border-t-ui-cyan" />
        </div>
      </div>
      <div class="space-y-2 p-3">
        <h3 class="line-clamp-2 text-sm font-bold leading-snug text-ui-text">
          {{ item.vod_name || item.title }}
        </h3>
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="rounded-full bg-ui-accent/[0.15] px-2 py-0.5 text-[10px] font-bold text-ui-accent">
            {{ item.source_name || item.sourceName }}
          </span>
          <span
            v-if="badgeFor(item)"
            class="rounded-full px-2 py-0.5 text-[10px] font-bold"
            :class="badgeClass(badgeFor(item).kind)"
          >{{ badgeFor(item).label }}</span>
        </div>
        <p class="line-clamp-2 text-xs leading-5 text-ui-muted">
          {{ item.vod_remarks || item.remarks || item.type_name || '暂无简介' }}
        </p>
      </div>
    </button>
  </div>
</template>

<script setup>
import AppIcon from '@/components/common/AppIcon.vue'
import { useQualityStore, qualityKey } from '@/stores/qualityStore'

defineProps({
  items: { type: Array, default: () => [] },
  loadingKey: { type: String, default: '' },
})

defineEmits(['open'])

const qualityStore = useQualityStore()

function itemKey(item) {
  return `${item.source_id || item.sourceId || ''}-${item.vod_id || item.id || ''}`
}

function badgeFor(item) {
  return qualityStore.badge(qualityKey(item.source_id || item.sourceId, item.vod_id || item.id))
}

function badgeClass(kind) {
  if (kind === 'value') return 'bg-ui-accent text-ui-ink'
  if (kind === 'loading') return 'bg-ui-cyan/[0.15] text-ui-cyan animate-pulse'
  return 'bg-white/[0.055] text-ui-muted/80'
}
</script>
