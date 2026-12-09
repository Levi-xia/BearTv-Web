<template>
  <BearModal :open="open" title="选择弹幕" @close="$emit('close')">
    <div class="space-y-4">
      <div>
        <label class="mb-2 block ui-field-label">弹幕 Host</label>
        <select
          v-model="localHostId"
          class="ui-input"
          @change="handleHostChange"
        >
          <option v-for="host in sourceStore.danmuHosts" :key="host.id" :value="host.id">{{ host.name }}</option>
        </select>
      </div>

      <div>
        <label class="mb-2 block ui-field-label">剧集名称</label>
        <div class="flex gap-2">
          <input
            v-model="query"
            type="text"
            class="ui-input min-w-0 flex-1"
            placeholder="如：逐玉 S01E10"
            @keyup.enter="runSearch"
          />
          <BearButton class="shrink-0 px-4 text-sm" :disabled="danmakuStore.loading" @click="runSearch">
            {{ danmakuStore.loading ? '搜索中' : '搜索' }}
          </BearButton>
        </div>
      </div>

      <div class="space-y-2">
        <button
          v-for="(match, index) in danmakuStore.matches"
          :key="match.episodeId || index"
          class="ui-card w-full px-4 py-3 text-left transition hover:border-ui-accent/30 hover:bg-white/[0.07] disabled:pointer-events-none disabled:opacity-60"
          :disabled="danmakuStore.loading"
          @click="selectMatch(match)"
        >
          <p class="text-sm font-bold text-ui-text">{{ match.animeTitle }}</p>
          <p class="text-xs font-medium text-ui-muted">{{ match.episodeTitle }}</p>
        </button>

        <p v-if="!danmakuStore.loading && !danmakuStore.matches.length" class="py-6 text-center text-sm font-bold text-ui-muted">
          {{ danmakuStore.error || '未找到匹配的弹幕' }}
        </p>
      </div>
    </div>
  </BearModal>
</template>

<script setup>
import { ref, watch } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'
import { useSourceStore } from '@/stores/sourceStore'
import { useDanmakuStore } from '@/stores/danmakuStore'

const props = defineProps({
  open: { type: Boolean, default: false },
  defaultQuery: { type: String, default: '' },
})

const emit = defineEmits(['close', 'loaded'])

const sourceStore = useSourceStore()
const danmakuStore = useDanmakuStore()

const localHostId = ref(sourceStore.selectedDanmuHostId)
const query = ref('')

watch(
  () => props.open,
  isOpen => {
    if (!isOpen) return
    localHostId.value = sourceStore.selectedDanmuHostId
    query.value = props.defaultQuery
    runSearch()
  },
)

function handleHostChange() {
  sourceStore.selectDanmuHost(localHostId.value)
  runSearch()
}

function runSearch() {
  const host = sourceStore.danmuHosts.find(item => item.id === localHostId.value)
  if (!host) return
  danmakuStore.search(host, query.value)
}

async function selectMatch(match) {
  const host = sourceStore.danmuHosts.find(item => item.id === localHostId.value)
  if (!host) return
  const items = await danmakuStore.loadFromMatch(host, match)
  emit('loaded', items)
  emit('close')
}
</script>
