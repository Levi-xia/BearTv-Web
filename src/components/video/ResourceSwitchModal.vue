<template>
  <BearModal :open="open" title="切换播放资源" @close="$emit('close')">
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-bold text-ui-muted">{{ title || '当前剧集' }}</p>
        <span v-if="loading" class="text-xs font-bold text-ui-muted">正在检测资源</span>
        <span v-else-if="resources.length" class="text-xs font-bold text-ui-muted">{{ resources.length }} 个资源</span>
      </div>

      <LoadingState v-if="loading && !resources.length" class="min-h-32">
        正在搜索并测试播放资源...
      </LoadingState>

      <div v-else-if="error && !resources.length" class="ui-card p-6 text-center text-sm font-semibold text-ui-danger">
        {{ error }}
      </div>

      <div v-else-if="!resources.length" class="ui-card p-6 text-center text-sm font-semibold text-ui-muted">
        暂无可切换资源
      </div>

      <div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="resource in resources"
          :key="resource.key"
          type="button"
          :disabled="resource.isCurrent || !resource.available || selecting"
          class="group flex min-w-0 gap-3 rounded-card border p-3 text-left transition focus:outline-none"
          :class="resource.isCurrent
            ? 'cursor-default border-ui-accent/[0.45] bg-ui-accent/[0.12]'
            : resource.available
              ? 'border-white/[0.10] bg-white/[0.04] hover:-translate-y-0.5 hover:border-ui-accent/[0.35] hover:bg-white/[0.07]'
              : 'cursor-not-allowed border-white/[0.08] bg-white/[0.025] opacity-60'"
          @click="$emit('select', resource)"
        >
          <div class="h-24 w-16 shrink-0 overflow-hidden rounded-ui border border-white/[0.10] bg-ui-elevated">
            <img
              v-if="resource.cover && !failedCovers.has(resource.key)"
              :src="resource.cover"
              :alt="resource.title || resource.sourceName"
              class="h-full w-full object-cover"
              @error="markCoverFailed(resource.key)"
            />
            <div v-else class="flex h-full items-center justify-center text-ui-muted/60">
              <AppIcon name="film" :size="26" />
            </div>
          </div>

          <div class="min-w-0 flex-1 py-1">
            <p class="truncate text-sm font-bold text-ui-text">{{ resource.sourceName }}</p>
            <p class="mt-1 truncate text-xs font-medium text-ui-muted">{{ resource.title || '未知剧集' }}</p>
            <p class="mt-2 text-xs font-semibold" :class="resource.available ? 'text-ui-muted' : 'text-ui-danger'">
              {{ resource.episodeCount ? `${resource.episodeCount} 集` : '暂无集数' }}
              <span class="mx-1">·</span>
              {{ statusText(resource) }}
            </p>
            <p v-if="resource.error && !resource.isCurrent" class="mt-1 truncate text-[11px] font-bold text-ui-danger">
              {{ resource.error }}
            </p>
          </div>

          <span
            v-if="resource.isCurrent"
            class="shrink-0 self-start rounded-full bg-ui-accent px-2 py-1 text-[10px] font-bold text-ui-ink"
          >
            当前
          </span>
        </button>
      </div>

      <p v-if="error && resources.length" class="text-xs font-bold text-ui-danger">{{ error }}</p>
    </div>
  </BearModal>
</template>

<script setup>
import { ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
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
