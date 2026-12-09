<template>
  <BearModal :open="open" title="选择弹幕" @close="$emit('close')">
    <div class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-black text-brown-soft">弹幕 Host</label>
        <select
          v-model="localHostId"
          class="h-11 w-full rounded-full border-4 border-[#c47d2c] bg-white/85 px-4 text-brown outline-none"
          @change="handleHostChange"
        >
          <option v-for="host in sourceStore.danmuHosts" :key="host.id" :value="host.id">{{ host.name }}</option>
        </select>
      </div>

      <div>
        <label class="mb-2 block text-sm font-black text-brown-soft">剧集名称</label>
        <div class="flex gap-2">
          <input
            v-model="query"
            type="text"
            class="h-11 min-w-0 flex-1 rounded-full border-4 border-[#c47d2c] bg-white/85 px-4 text-brown outline-none"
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
          class="w-full rounded-3xl border-2 border-white/70 bg-white/70 px-4 py-3 text-left transition hover:border-[#c47d2c] disabled:pointer-events-none disabled:opacity-60"
          :disabled="danmakuStore.loading"
          @click="selectMatch(match)"
        >
          <p class="text-sm font-black text-brown">{{ match.animeTitle }}</p>
          <p class="text-xs font-bold text-brown-soft">{{ match.episodeTitle }}</p>
        </button>

        <p v-if="!danmakuStore.loading && !danmakuStore.matches.length" class="py-6 text-center text-sm font-bold text-brown-soft">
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
