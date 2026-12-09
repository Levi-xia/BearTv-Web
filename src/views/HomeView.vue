<template>
  <section class="relative">
    <div
      class="mx-auto flex max-w-3xl flex-col items-center justify-center space-y-5 text-center"
      :class="hasSearched ? 'min-h-0 pt-6 sm:pt-4' : 'min-h-[calc(100vh-14rem)]'"
    >
      <SearchBar v-model="searchStore.query" :loading="searchStore.loading" @search="doSearch" />

      <div v-if="searchStore.searchHistory.length" class="flex flex-wrap items-center justify-center gap-2">
        <span class="text-xs font-semibold text-ui-muted">最近搜索</span>
        <button
          v-for="(keyword, index) in searchStore.searchHistory"
          :key="keyword"
          class="ui-chip hover:border-ui-accent/30 hover:bg-ui-accent/10 hover:text-ui-text"
          @click="searchKeyword(keyword)"
        >
          {{ keyword }}
        </button>
        <button
          class="text-xs font-semibold text-ui-muted underline decoration-white/20 underline-offset-4 hover:text-ui-text"
          @click="searchStore.clearHistory"
        >清空</button>
      </div>
    </div>

    <div v-if="hasSearched" class="mx-auto mt-6 max-w-6xl">
      <LoadingState v-if="searchStore.loading">正在从各个数据源里找熊熊内容...</LoadingState>

      <div v-if="searchStore.error" class="bear-panel border-ui-danger/25 bg-ui-danger/10 p-4 text-sm font-semibold text-ui-danger">
        {{ searchStore.error }}
      </div>

      <EmptyState v-else-if="!searchStore.loading && !searchStore.results.length && searchStore.lastQuery" icon="search" title="没有找到结果">
        尝试换个关键词，或者切换更多数据源。
      </EmptyState>

      <ResultGrid v-else-if="!searchStore.loading" :items="searchStore.results" :loading-key="openingKey" @open="openDetail" />
    </div>

    <div v-if="detailError" class="fixed bottom-4 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-ui border border-ui-danger/30 bg-ui-surface/95 px-4 py-2 text-sm font-semibold text-ui-danger shadow-ui-card backdrop-blur-xl">
      {{ detailError }}
    </div>

    <BearModal :open="uiStore.settingsOpen" title="设置" @close="uiStore.settingsOpen = false">
      <SettingsDrawer />
    </BearModal>

    <BearModal :open="uiStore.historyOpen" title="观看历史" @close="uiStore.historyOpen = false">
      <HistoryDrawer
        :items="videoStore.viewingHistory"
        @open="openHistoryItem"
        @clear="clearHistory"
        @remove="removeHistoryItem"
      />
    </BearModal>

    <DetailModal
      :open="detailOpen"
      :detail="currentDetail"
      @close="detailOpen = false"
      @play="goPlay"
      @play-first="goPlayFirst"
    />

    <DisclaimerModal :open="authStore.disclaimerOpen" @close="authStore.acknowledgeDisclaimer" />
    <PasswordModal
      :open="authStore.passwordModalOpen"
      :error="authStore.passwordError"
      :required="authStore.isPasswordRequired()"
      @close="authStore.passwordModalOpen = false"
      @submit="submitPassword"
    />
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import SearchBar from '@/components/search/SearchBar.vue'
import ResultGrid from '@/components/search/ResultGrid.vue'
import DetailModal from '@/components/video/DetailModal.vue'
import DisclaimerModal from '@/components/layout/DisclaimerModal.vue'
import PasswordModal from '@/components/layout/PasswordModal.vue'
import HistoryDrawer from '@/components/history/HistoryDrawer.vue'
import SettingsDrawer from '@/components/settings/SettingsDrawer.vue'
import BearModal from '@/components/common/BearModal.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { useSearchStore } from '@/stores/searchStore'
import { useSourceStore } from '@/stores/sourceStore'
import { useVideoStore } from '@/stores/videoStore'
import { useAuthStore } from '@/stores/authStore'
import { useUiStore } from '@/stores/uiStore'
import { fetchVideoDetail } from '@/services/cmsClient'

const router = useRouter()
const searchStore = useSearchStore()
const sourceStore = useSourceStore()
const videoStore = useVideoStore()
const authStore = useAuthStore()
const uiStore = useUiStore()

const detailOpen = ref(false)
const detailError = ref('')
const openingKey = ref('')
const currentDetail = ref(null)

const hasSearched = computed(() => Boolean(searchStore.loading || searchStore.lastQuery))

onMounted(() => {
  authStore.refreshGate()
})

async function doSearch() {
  await searchStore.search(searchStore.query)
}

async function searchKeyword(keyword) {
  searchStore.setQuery(keyword)
  await searchStore.search(keyword)
}

/** 清空后立即关闭弹层，避免留下遮罩挡住页面操作 */
function clearHistory() {
  videoStore.clearViewingHistory()
  uiStore.historyOpen = false
}

/** 单条删除后保持弹层打开，方便连续清理 */
function removeHistoryItem(item) {
  videoStore.removeHistoryItem(item.sourceId, item.id)
}

function resultKey(item) {
  return `${item.source_id || item.sourceId || ''}-${item.vod_id || item.id || ''}`
}

async function openDetail(item) {
  if (!authStore.requirePassword()) return
  const sourceRef = { id: item.source_id || item.sourceId, name: item.source_name || item.sourceName }
  openingKey.value = resultKey(item)
  detailError.value = ''
  try {
    const detail = await fetchVideoDetail(sourceRef, String(item.vod_id || item.id), sourceStore.customApis)
    const merged = {
      ...item,
      ...detail,
      id: String(item.vod_id || item.id),
      sourceId: sourceRef.id,
      sourceName: sourceRef.name,
    }
    if (!merged.playLines?.some(line => line.length)) {
      detailError.value = '该片源暂无可播放线路，请换一个源试试'
      return
    }
    videoStore.setCurrentVideo(item)
    videoStore.setCurrentSourceRef(sourceRef)
    currentDetail.value = merged
    videoStore.setCurrentDetail(currentDetail.value)
    detailOpen.value = true
  } catch (error) {
    console.error(error)
    detailError.value = error?.message || '加载详情失败，请检查网络或数据源'
  } finally {
    openingKey.value = ''
  }
}

async function openHistoryItem(item) {
  if (!authStore.requirePassword()) return
  uiStore.historyOpen = false
  const query = {
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    detailId: item.id,
  }
  // 只有确实记录过播放进度时才带上 lineIndex/episodeIndex，
  // 否则交给 PlayerView 按“未指定选集”的逻辑自动读取历史进度
  if (item.lineIndex !== undefined && item.episodeIndex !== undefined) {
    query.lineIndex = String(item.lineIndex)
    query.episodeIndex = String(item.episodeIndex)
  }
  router.push({ name: 'play', query })
}

function goPlay(payload) {
  if (!authStore.requirePassword()) return
  if (!currentDetail.value) return
  router.push({
    name: 'play',
    query: {
      sourceId: currentDetail.value.sourceId,
      sourceName: currentDetail.value.sourceName,
      detailId: currentDetail.value.id,
      lineIndex: String(payload.lineIndex ?? 0),
      episodeIndex: String(payload.episodeIndex ?? 0),
    },
  })
}

function goPlayFirst() {
  goPlay({ lineIndex: 0, episodeIndex: 0 })
}

async function submitPassword(password) {
  const ok = await authStore.submitPassword(password)
  if (ok) {
    await doSearch()
  }
}
</script>
