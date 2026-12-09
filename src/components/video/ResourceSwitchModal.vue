<template>
  <BearModal :open="open" title="切换播放资源" @close="$emit('close')">
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-bold text-brown-soft">{{ title || '当前剧集' }}</p>
        <span v-if="loading" class="text-xs font-black text-brown-soft">正在检测资源</span>
        <span v-else-if="resources.length" class="text-xs font-black text-brown-soft">{{ resources.length }} 个资源</span>
      </div>

      <LoadingState v-if="loading && !resources.length" class="min-h-32">
        正在搜索并测试播放资源...
      </LoadingState>

      <div v-else-if="error && !resources.length" class="rounded-3xl bg-white/70 p-6 text-center text-sm font-bold text-[#b84f4f]">
        {{ error }}
      </div>

      <div v-else-if="!resources.length" class="rounded-3xl bg-white/70 p-6 text-center text-sm font-bold text-brown-soft">
        暂无可切换资源
      </div>

      <div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="resource in resources"
          :key="resource.key"
          type="button"
          :disabled="resource.isCurrent || !resource.available || selecting"
          class="group flex min-w-0 gap-3 rounded-3xl border-4 p-3 text-left transition focus:outline-none"
          :class="resource.isCurrent
            ? 'cursor-default border-[#c47d2c] bg-honey/70'
            : resource.available
              ? 'border-white/70 bg-white/80 hover:-translate-y-0.5 hover:border-[#c47d2c] hover:bg-white'
              : 'cursor-not-allowed border-white/50 bg-white/45 opacity-70'"
          @click="$emit('select', resource)"
        >
          <div class="h-24 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-white/80 bg-[#ffe7b8]">
            <img
              v-if="resource.cover && !failedCovers.has(resource.key)"
              :src="resource.cover"
              :alt="resource.title || resource.sourceName"
              class="h-full w-full object-cover"
              @error="markCoverFailed(resource.key)"
            />
            <div v-else class="flex h-full items-center justify-center text-3xl">🐻</div>
          </div>

          <div class="min-w-0 flex-1 py-1">
            <p class="truncate text-sm font-black text-brown">{{ resource.sourceName }}</p>
            <p class="mt-1 truncate text-xs font-bold text-brown-soft">{{ resource.title || '未知剧集' }}</p>
            <p class="mt-2 text-xs font-black" :class="resource.available ? 'text-brown-soft' : 'text-[#b84f4f]'">
              {{ resource.episodeCount ? `${resource.episodeCount} 集` : '暂无集数' }}
              <span class="mx-1">·</span>
              {{ statusText(resource) }}
            </p>
            <p v-if="resource.error && !resource.isCurrent" class="mt-1 truncate text-[11px] font-bold text-[#b84f4f]">
              {{ resource.error }}
            </p>
          </div>

          <span
            v-if="resource.isCurrent"
            class="shrink-0 self-start rounded-full bg-[#c47d2c] px-2 py-1 text-[10px] font-black text-white"
          >
            当前
          </span>
        </button>
      </div>

      <p v-if="error && resources.length" class="text-xs font-bold text-[#b84f4f]">{{ error }}</p>
    </div>
  </BearModal>
</template>

<script setup>
import { ref } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import LoadingState from '@/components/common/LoadingState.vue'

defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  resources: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  selecting: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

defineEmits(['close', 'select'])

const failedCovers = ref(new Set())

function markCoverFailed(key) {
  failedCovers.value = new Set([...failedCovers.value, key])
}

function statusText(resource) {
  if (resource.isCurrent) return '当前播放'
  if (!resource.available) {
    return resource.status === 'not-found' ? '未找到' : '不可播放'
  }
  if (resource.latencyNote) return `${resource.latency} ms · ${resource.latencyNote}`
  return Number.isFinite(resource.latency) ? `${resource.latency} ms` : '测速完成'
}
</script>
