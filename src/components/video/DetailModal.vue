<template>
  <BearModal :open="open" :title="detail?.title || detail?.vod_name || '视频详情'" @close="$emit('close')">
    <div v-if="detail" class="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div class="overflow-hidden rounded-panel border border-white/[0.10] bg-ui-elevated shadow-ui-card">
        <img
          v-if="detail.cover || detail.vod_pic"
          :src="detail.cover || detail.vod_pic"
          class="h-full w-full object-cover"
          :alt="detail.title || detail.vod_name"
        />
        <div v-else class="flex aspect-[3/4] items-center justify-center text-ui-muted/60">
          <AppIcon name="film" :size="52" />
        </div>
      </div>
      <div class="space-y-4">
        <div class="space-y-2">
          <h3 class="text-2xl font-extrabold text-ui-text">{{ detail.title || detail.vod_name }}</h3>
          <p class="text-sm leading-6 text-ui-muted">{{ detail.desc || detail.vod_content }}</p>
        </div>

        <div class="grid gap-3 text-sm font-bold text-ui-muted sm:grid-cols-2">
          <div class="ui-card p-3">年份：{{ detail.year || detail.vod_year || '未知' }}</div>
          <div class="ui-card p-3">地区：{{ detail.area || detail.vod_area || '未知' }}</div>
          <div class="ui-card p-3">导演：{{ detail.director || detail.vod_director || '未知' }}</div>
          <div class="ui-card p-3">主演：{{ detail.actor || detail.vod_actor || '未知' }}</div>
        </div>

        <div class="ui-card p-4">
          <p class="mb-3 text-sm font-bold text-ui-text">选集预览</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="(line, lineIndex) in detail.playLines || []"
              :key="lineIndex"
              class="ui-chip hover:border-ui-accent/[0.35] hover:bg-ui-accent/10 hover:text-ui-text"
              @click="$emit('play', { lineIndex, episodeIndex: 0 })"
            >
              第 {{ lineIndex + 1 }} 线路 · {{ line.length }} 集
            </button>
          </div>
        </div>

        <div class="flex flex-wrap gap-3">
          <BearButton @click="$emit('play-first')">
            <AppIcon name="play" :size="16" />
            立即播放
          </BearButton>
          <BearButton variant="soft" @click="$emit('close')">关闭</BearButton>
        </div>
      </div>
    </div>
  </BearModal>
</template>

<script setup>
import AppIcon from '@/components/common/AppIcon.vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'

defineProps({
  open: { type: Boolean, default: false },
  detail: { type: Object, default: null },
})

defineEmits(['close', 'play', 'play-first'])
</script>
