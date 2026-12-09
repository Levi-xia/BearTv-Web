<template>
  <section class="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
    <div class="min-w-0 space-y-5">
      <ArtPlayerHost
        v-if="playUrl"
        :key="playerKey"
        :url="playUrl"
        :title="currentDetail?.title || currentDetail?.vod_name || ''"
        :danmaku-items="danmakuStore.danmuItems"
        :danmaku-offset="danmakuOffset"
        :episode-label="currentEpisodeLabel"
        :resume-time="resumeTime"
        :playback-rate="playbackRate"
        :skip-profile="watchRoom.active && !watchRoom.isOwner ? {} : skipProfile"
        :room-follower="watchRoom.active && !watchRoom.isOwner"
        :room-active="watchRoom.active"
        :room-connected="watchRoom.connected"
        :room-member-count="watchRoom.state?.members?.length || 0"
        :room-member-id="watchRoom.state?.memberId || ''"
        :room-latency="watchRoom.latency"
        :room-drift="drift"
        :has-next="hasNextEpisode"
        @time-update="handleTimeUpdate"
        @pause="handlePlayerPause"
        @play="handlePlayerPlay"
        @playing="handlePlayerPlaying"
        @seeked="handlePlayerSeeked"
        @playback-rate-change="handlePlaybackRateChange"
        ref="playerHostRef"
        @next="playNext(true)"
        @ended="playNext()"
        @error="handlePlayerError"
      />

      <LoadingState v-else-if="detailLoading" class="aspect-video">正在校验播放线路...</LoadingState>

      <div v-else class="bear-panel flex aspect-video flex-col items-center justify-center gap-3 p-8 text-center text-sm font-bold text-brown-soft">
        <span class="text-3xl">🐾</span>
        <p>{{ detailError || '暂无可播放地址，请返回选择其他线路。' }}</p>
        <BearButton variant="soft" class="text-xs" @click="goHome">返回首页</BearButton>
      </div>

      <div class="bear-panel p-4 sm:p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-lg font-black text-brown">线路与选集</h3>
            <p class="text-sm text-brown-soft">点击任意集数即可切换，页面会保存播放进度。</p>
          </div>
          <div class="text-sm font-bold text-brown-soft">当前：{{ currentEpisodeLabel }}</div>
        </div>

        <div class="space-y-4">
          <div v-for="(line, lineIndex) in playLines" :key="lineIndex" class="rounded-3xl bg-white/70 p-4">
            <div class="mb-3 flex items-center justify-between gap-2">
              <p class="text-sm font-black text-brown">第 {{ lineIndex + 1 }} 线路</p>
              <span class="text-xs font-bold text-brown-soft">{{ line.length }} 集</span>
            </div>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="(episode, episodeIndex) in line"
                :key="episode.url + episodeIndex"
                class="rounded-full border-2 px-3 py-1.5 text-xs font-black transition"
                :class="lineIndex === currentLineIndex && episodeIndex === currentEpisodeIndex ? 'border-[#c47d2c] bg-honey text-brown shadow-[0_4px_0_#c47d2c]' : 'border-white/80 bg-white text-brown-soft'"
                @click="selectEpisode(lineIndex, episodeIndex, episode.url)"
              >
                {{ episode.title || `第${episodeIndex + 1}集` }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="space-y-5">
      <div v-if="watchRoomEnabled" class="bear-panel border-2 border-[#c47d2c]/50 bg-[#fff7e8] p-4 sm:p-5">
        <div class="mb-4 flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-black uppercase tracking-[0.14em] text-brown-soft">Watch room</p>
            <h3 class="text-lg font-black text-brown">一起观看</h3>
          </div>
          <span v-if="watchRoom.active" class="rounded-full px-3 py-1 text-xs font-black" :class="watchRoom.connected ? 'bg-[#dff5df] text-[#39733d]' : 'bg-[#fff0ee] text-[#b84f4f]'">
            {{ watchRoom.connected ? '已连接' : '重连中' }}
          </span>
        </div>
        <p v-if="!watchRoom.active" class="text-sm font-bold leading-6 text-brown-soft">邀请朋友一起同步观看当前剧集。</p>
        <div v-if="watchRoom.active" class="grid grid-cols-2 gap-2 text-xs font-bold text-brown-soft">
          <span class="rounded-2xl bg-white/70 px-3 py-2">{{ watchRoom.isOwner ? '房主' : '成员' }}</span>
          <span class="rounded-2xl bg-white/70 px-3 py-2">{{ watchRoom.state?.members.length || 0 }} 人</span>
          <span class="rounded-2xl bg-white/70 px-3 py-2">进度差 {{ drift.toFixed(1) }} 秒</span>
          <span class="rounded-2xl bg-white/70 px-3 py-2">延迟 {{ watchRoom.latency ?? '--' }} ms</span>
        </div>
        <div v-if="watchRoom.active" class="mt-4 grid grid-cols-2 gap-2">
          <BearButton v-if="roomInviteLink" variant="soft" class="w-full text-xs" @click="roomInviteOpen = true">邀请成员</BearButton>
          <BearButton variant="soft" class="w-full text-xs" @click="manualSync">同步进度</BearButton>
          <BearButton variant="soft" class="w-full text-xs" @click="watchRoom.leave()">离开房间</BearButton>
          <BearButton v-if="watchRoom.isOwner" variant="soft" class="w-full text-xs" @click="watchRoom.send({type:'close'})">结束房间</BearButton>
        </div>
        <BearButton
          v-else
          full
          variant="soft"
          class="mt-4"
          :disabled="creatingRoom || !detailMatchesRoute || !playUrl"
          @click="createRoom"
        >
          {{ creatingRoom ? '创建中...' : '邀请一起观看' }}
        </BearButton>
        <p v-if="watchRoom.error" class="mt-3 rounded-2xl bg-[#fff0ee] px-3 py-2 text-xs font-bold text-[#b84f4f]">{{ watchRoom.error }}</p>
      </div>

      <div class="bear-panel p-4 sm:p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-lg font-black text-brown">当前视频信息</h3>
          <BearButton
            variant="soft"
            class="text-xs"
            :disabled="watchRoom.active || !detailMatchesRoute || resourceSelecting"
            @click="openResourceModal"
          >
            切换资源
          </BearButton>
        </div>
        <div class="space-y-2 text-sm leading-6 text-brown-soft">
          <p><span class="font-black text-brown">来源：</span>{{ currentDetail?.sourceName || sourceName }}</p>
          <p><span class="font-black text-brown">年份：</span>{{ currentDetail?.year || currentDetail?.vod_year || '未知' }}</p>
          <p><span class="font-black text-brown">地区：</span>{{ currentDetail?.area || currentDetail?.vod_area || '未知' }}</p>
          <p><span class="font-black text-brown">备注：</span>{{ currentDetail?.remarks || currentDetail?.vod_remarks || '无' }}</p>
        </div>
      </div>

      <div class="bear-panel p-4 sm:p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-lg font-black text-brown">播放设置</h3>
          <span class="rounded-full bg-white/70 px-3 py-1 text-xs font-black text-brown-soft">当前剧：{{ currentShowLabel }}</span>
        </div>
        <div class="space-y-3 text-sm font-bold text-brown-soft">
          <label class="flex items-center justify-between gap-3 rounded-3xl bg-white/70 px-4 py-3">
            <span>自动连播</span>
            <input
              v-model="autoplayEnabled"
              type="checkbox"
              class="h-5 w-5 accent-[#ffb347]"
              @change="saveAutoplay"
            />
          </label>
          <label class="flex items-center justify-between gap-3 rounded-3xl bg-white/70 px-4 py-3">
            <span>跳过片头片尾</span>
            <input
              :checked="skipProfile.enabled"
              type="checkbox"
              class="h-5 w-5 accent-[#ffb347]"
              @change="updateSkipProfile({ enabled: $event.target.checked })"
            />
          </label>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="rounded-3xl bg-white/70 px-4 py-3">
              <span class="mb-2 block">片头秒数</span>
              <input
                :value="skipProfile.introDuration"
                type="number"
                min="0"                step="1"
                inputmode="numeric"
                class="h-11 w-full rounded-full border-4 border-[#c47d2c] bg-white/90 px-4 text-center text-base font-black text-brown outline-none"
                @change="updateSkipDuration('introDuration', $event.target.value)"
              />
            </label>
            <label class="rounded-3xl bg-white/70 px-4 py-3">
              <span class="mb-2 block">片尾秒数</span>
              <input
                :value="skipProfile.endingDuration"
                type="number"
                min="0"                step="1"
                inputmode="numeric"
                class="h-11 w-full rounded-full border-4 border-[#c47d2c] bg-white/90 px-4 text-center text-base font-black text-brown outline-none"
                @change="updateSkipDuration('endingDuration', $event.target.value)"
              />
            </label>
          </div>
        </div>
      </div>

      <div class="bear-panel p-4 sm:p-5">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h3 class="text-lg font-black text-brown">弹幕</h3>
          <span class="rounded-full bg-honey px-3 py-1 text-xs font-black text-brown">
            {{ danmakuStore.danmuItems.length }} 条
          </span>
        </div>
        <div class="space-y-3 text-sm font-bold text-brown-soft">
          <select
            v-model="sourceStore.selectedDanmuHostId"
            class="h-11 w-full rounded-full border-4 border-[#c47d2c] bg-white/85 px-4 text-brown outline-none"
            @change="sourceStore.selectDanmuHost(sourceStore.selectedDanmuHostId)"
          >
            <option v-for="host in sourceStore.danmuHosts" :key="host.id" :value="host.id">{{ host.name }}</option>
          </select>
          <BearButton
            full
            variant="soft"
            :disabled="danmakuStore.loading"
            @click="danmakuModalOpen = true"
          >
            {{ danmakuStore.loading ? '匹配中...' : '手动匹配弹幕' }}
          </BearButton>
          <div class="flex items-center justify-between rounded-3xl bg-white/70 px-4 py-3">
            <span>弹幕时间差</span>
            <div class="flex items-center gap-2">
              <button type="button" class="h-9 w-9 rounded-full border-2 border-[#c47d2c] bg-white text-lg font-black text-brown" :disabled="danmakuOffset <= -300" @click="adjustDanmakuOffset(-1)">−</button>
              <span class="min-w-16 text-center text-brown">{{ danmakuOffset >= 0 ? '+' : '' }}{{ danmakuOffset }}秒</span>
              <button type="button" class="h-9 w-9 rounded-full border-2 border-[#c47d2c] bg-white text-lg font-black text-brown" :disabled="danmakuOffset >= 300" @click="adjustDanmakuOffset(1)">+</button>
            </div>
          </div>
          <p v-if="danmakuStore.error" class="text-xs text-[#b84f4f]">{{ danmakuStore.error }}</p>
        </div>
      </div>
    </div>
  </section>

  <DanmakuMatchModal
    :open="danmakuModalOpen"
    :default-query="danmakuDefaultQuery"
    @close="danmakuModalOpen = false"
  />

  <ResourceSwitchModal
    :open="resourceModalOpen"
    :title="currentShowLabel"
    :resources="resourceItems"
    :loading="resourceLoading"
    :selecting="resourceSelecting"
    :error="resourceError"
    @close="closeResourceModal"
    @select="switchResource"
  />

  <PlayerControlPanel
    :get-player="getPlayer"
    :playback-title="playbackTitle"
    :playback-rate="playbackRate"
    @playback-rate-change="handlePlaybackRateChange"
  />

  <PasswordModal
    :open="authStore.passwordModalOpen"
    :error="authStore.passwordError"
    :required="authStore.isPasswordRequired()"
    @close="authStore.passwordModalOpen = false"
    @submit="submitPassword"
  />

  <BearModal :open="roomInviteOpen" title="一起观看" @close="roomInviteOpen = false">
    <p class="text-sm font-bold text-brown-soft">复制下面的链接邀请其他人加入房间。</p>
    <input :value="roomInviteLink" readonly class="mt-4 h-11 w-full rounded-full border-4 border-[#c47d2c] bg-white px-4 text-xs text-brown" @focus="$event.target.select()" />
    <BearButton full class="mt-4" @click="copyRoomLink">复制邀请链接</BearButton>
  </BearModal>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BearButton from '@/components/common/BearButton.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import ArtPlayerHost from '@/components/player/ArtPlayerHost.vue'
import DanmakuMatchModal from '@/components/player/DanmakuMatchModal.vue'
import ResourceSwitchModal from '@/components/video/ResourceSwitchModal.vue'
import PlayerControlPanel from '@/components/player/PlayerControlPanel.vue'
import PasswordModal from '@/components/layout/PasswordModal.vue'
import BearModal from '@/components/common/BearModal.vue'
import { useVideoStore } from '@/stores/videoStore'
import { useSourceStore } from '@/stores/sourceStore'
import { useDanmakuStore } from '@/stores/danmakuStore'
import { useAuthStore } from '@/stores/authStore'
import { fetchVideoDetail } from '@/services/cmsClient'
import { loadResourceOptions } from '@/services/resourceSwitcher'
import { formatDanmuSearchName } from '@/services/danmakuClient'
import { readJson, writeJson } from '@/services/storage'
import { getPlaybackRate, normalizePlaybackTitle } from '@/services/playbackRate'
import { notifySync, flushNow } from '@/services/syncEngine'
import { useToast } from '@/composables/useToast'
import { STORAGE_KEYS } from '@/config/constants'
import { useWatchRoomStore } from '@/stores/watchRoomStore'
import { useAccountStore } from '@/stores/accountStore'
import { roomsEnabled } from '@/services/backendCapabilities'
import { getPublicWebUrl } from '@/services/backendConfig'
import { useQualityStore } from '@/stores/qualityStore'
import { computePlaybackRate, computeTargetPosition, isHostStalled, shouldReanchor, shouldSeek } from '@/services/watchRoomSync'
import { getDanmakuOffset, setDanmakuOffset } from '@/services/danmakuOffset'

const route = useRoute()
const router = useRouter()
const videoStore = useVideoStore()
const sourceStore = useSourceStore()
const danmakuStore = useDanmakuStore()
const authStore = useAuthStore()
const watchRoom = useWatchRoomStore()
const qualityStore = useQualityStore()
const accountStore = useAccountStore()
const watchRoomEnabled = roomsEnabled
const { showToast } = useToast()

const currentDetail = ref(null)
const currentLineIndex = ref(Number(route.query.lineIndex || 0))
const currentEpisodeIndex = ref(Number(route.query.episodeIndex || 0))
const playLines = ref([])
const playUrl = ref('')
const playerKey = ref(0)
const playerHostRef = ref(null)
const autoplayEnabled = ref(readJson(STORAGE_KEYS.autoplayEnabled, true))
const selectedPlaybackRate = ref(null)
const sourceName = ref(String(route.query.sourceName || ''))
const resumeTime = ref(0)
const detailLoading = ref(false)
const detailError = ref('')
const danmakuModalOpen = ref(false)
const roomInviteOpen = ref(false)
const roomInviteLink = ref('')
const drift = ref(0)
const creatingRoom = ref(false)
let forceSync = false
let lastSeek = 0
let blockedPlay = false
let lastHostTime = -1
let lastHostAdvanceAt = 0
let lastPlayPublishAt = 0
const danmakuOffset = ref(0)
const resourceModalOpen = ref(false)
const resourceItems = ref([])
const resourceLoading = ref(false)
const resourceError = ref('')
const resourceSelecting = ref(false)
const pendingResourceResume = ref(null)
let resourceRequestId = 0
let resourceAbortController = null
let detailRequestId = 0
const progressKey = computed(() => `${currentDetail.value?.sourceId || route.query.sourceId || ''}_${currentDetail.value?.id || route.query.detailId || ''}_${currentLineIndex.value}_${currentEpisodeIndex.value}`)
const skipKey = computed(() => `${currentDetail.value?.sourceId || route.query.sourceId || ''}_${currentDetail.value?.id || route.query.detailId || ''}`)
const playbackTitle = computed(() => normalizePlaybackTitle(currentDetail.value?.title || currentDetail.value?.vod_name))
const playbackRate = computed(() => selectedPlaybackRate.value ?? getPlaybackRate(playbackTitle.value))
const skipProfile = computed(() => videoStore.getSkipProfile(skipKey.value))
const detailMatchesRoute = computed(() => Boolean(
  currentDetail.value
  && String(currentDetail.value.sourceId || '') === String(route.query.sourceId || '')
  && String(currentDetail.value.id || '') === String(route.query.detailId || ''),
))
const currentShowLabel = computed(() => currentDetail.value?.title || currentDetail.value?.vod_name || sourceName.value || '当前剧')
const danmakuSourceLabel = computed(() => currentDetail.value?.sourceName || sourceName.value)
const currentEpisodeLabel = computed(() => {
  const line = playLines.value[currentLineIndex.value] || []
  const ep = line[currentEpisodeIndex.value]
  return ep?.title || `第${currentEpisodeIndex.value + 1}集`
})
/** 当前线路是否还有下一集：决定播放器控制条上的「下一集」按钮要不要出现 */
const hasNextEpisode = computed(() => {
  const line = playLines.value[currentLineIndex.value] || []
  return currentEpisodeIndex.value + 1 < line.length
})
const danmakuDefaultQuery = computed(() => {
  const title = currentDetail.value?.title || currentDetail.value?.vod_name || ''
  return formatDanmuSearchName(title, currentEpisodeIndex.value)
})

async function createRoom() {
  if (creatingRoom.value || !authStore.requirePassword()) return
  if (!accountStore.isAuthed) { accountStore.openLogin(); return }
  creatingRoom.value = true
  try {
    const inviteBase = getPublicWebUrl()
    const created = await watchRoom.create({
      sourceId: currentDetail.value.sourceId,
      sourceName: currentDetail.value.sourceName,
      detailId: currentDetail.value.id,
      lineIndex: currentLineIndex.value,
      episodeIndex: currentEpisodeIndex.value,
      title: currentShowLabel.value,
      episodeLabel: currentEpisodeLabel.value,
    }, localPlayback())
    roomInviteLink.value = `${inviteBase}/watch-room/${created.roomId}#${created.inviteToken}`
    roomInviteOpen.value = true
    await watchRoom.connect(created.roomId, '', true)
    await router.replace({query:{...route.query,roomId:created.roomId}})
  } catch (error) {
    showToast(error.message || '创建房间失败')
  } finally { creatingRoom.value = false }
}

async function copyRoomLink() {
  try { await navigator.clipboard.writeText(roomInviteLink.value); showToast('邀请链接已复制') }
  catch { showToast('请选中链接并复制') }
}

function loadDanmakuOffset() {
  danmakuOffset.value = getDanmakuOffset(currentShowLabel.value, danmakuSourceLabel.value)
}

function adjustDanmakuOffset(delta) {
  danmakuOffset.value = setDanmakuOffset(
    currentShowLabel.value,
    danmakuSourceLabel.value,
    danmakuOffset.value + delta,
  )
}

watch(playbackTitle, title => {
  selectedPlaybackRate.value = getPlaybackRate(title)
}, { immediate: true })

watch([currentShowLabel, danmakuSourceLabel], loadDanmakuOffset, { immediate: true })

function saveAutoplay() {
  writeJson(STORAGE_KEYS.autoplayEnabled, autoplayEnabled.value)
}

function handlePlaybackRateChange(rate) {
  if (watchRoom.active && !watchRoom.isOwner) return
  selectedPlaybackRate.value = Number(rate)
  publish('rate_change')
}

function getPlayer() {
  return playerHostRef.value?.getPlayer?.() || null
}

function goHome() {
  if (watchRoom.active) watchRoom.leave()
  router.push('/')
}

function closeResourceModal() {
  resourceModalOpen.value = false
  resourceRequestId += 1
  resourceAbortController?.abort()
  resourceAbortController = null
  resourceLoading.value = false
  resourceSelecting.value = false
}

function capturePlaybackPosition() {
  const currentTime = getPlayer()?.video?.currentTime
  return Number.isFinite(currentTime) && currentTime > 0 ? currentTime : null
}

async function openResourceModal() {
  if (!detailMatchesRoute.value || resourceLoading.value || resourceSelecting.value) return

  resourceAbortController?.abort()
  const controller = new AbortController()
  resourceAbortController = controller
  const requestId = ++resourceRequestId
  resourceModalOpen.value = true
  resourceItems.value = []
  resourceError.value = ''
  resourceLoading.value = true

  try {
    const resources = await loadResourceOptions({
      title: currentShowLabel.value,
      sourceRefs: sourceStore.selectedSourceRefs,
      customApis: sourceStore.customApis,
      currentSource: {
        id: currentDetail.value.sourceId,
        name: currentDetail.value.sourceName,
      },
      currentDetail: currentDetail.value,
      signal: controller.signal,
    })
    if (requestId !== resourceRequestId || !resourceModalOpen.value) return
    resourceItems.value = resources
  } catch (error) {
    if (error?.name === 'AbortError' || requestId !== resourceRequestId) return
    console.error(error)
    resourceError.value = error?.message || '资源加载失败，请稍后重试'
  } finally {
    if (requestId === resourceRequestId) {
      resourceLoading.value = false
      resourceAbortController = null
    }
  }
}

async function switchResource(resource) {
  if (!resource?.available || resource.isCurrent || resourceSelecting.value) return

  const lines = Array.isArray(resource.playLines) ? resource.playLines : []
  if (!lines.length) return

  const preferredLine = lines[currentLineIndex.value]
  const targetLineIndex = preferredLine?.length
    ? currentLineIndex.value
    : lines.findIndex(line => line?.length)
  const targetLine = lines[targetLineIndex] || []
  if (!targetLine.length) return

  const targetEpisodeIndex = Math.min(currentEpisodeIndex.value, targetLine.length - 1)
  const currentTime = capturePlaybackPosition()
  pendingResourceResume.value = currentTime === null
    ? null
    : {
        sourceId: resource.sourceId,
        detailId: resource.detailId,
        lineIndex: targetLineIndex,
        episodeIndex: targetEpisodeIndex,
        currentTime,
      }
  resourceError.value = ''
  closeResourceModal()
  resourceSelecting.value = true

  try {
    await router.replace({
      name: 'play',
      query: {
        sourceId: resource.sourceId,
        sourceName: resource.sourceName,
        detailId: resource.detailId,
        lineIndex: String(targetLineIndex),
        episodeIndex: String(targetEpisodeIndex),
      },
    })
  } catch (error) {
    console.error(error)
    resourceError.value = error?.message || '切换资源失败，请稍后重试'
  } finally {
    resourceSelecting.value = false
  }
}

async function loadDetail() {
  const requestId = ++detailRequestId
  if (!authStore.requirePassword()) return
  const sourceRef = {
    id: String(route.query.sourceId || ''),
    name: String(route.query.sourceName || sourceName.value),
  }
  sourceName.value = sourceRef.name
  const detailId = String(route.query.detailId || '')
  if (!sourceRef.id || !detailId) {
    detailError.value = '播放参数缺失，请返回重新选择'
    return
  }

  detailLoading.value = true
  detailError.value = ''
  playUrl.value = ''

  try {
    let detail = await fetchVideoDetail(sourceRef, detailId, sourceStore.customApis)
    if (requestId !== detailRequestId) return
    detail = {
      ...detail,
      id: detailId,
      sourceId: sourceRef.id,
      sourceName: sourceRef.name,
    }
    let lines = detail.playLines || []
    if (lines.length === 0) lines = [[]]

    let lineIndex = route.query.lineIndex !== undefined
      ? Math.max(0, Number(route.query.lineIndex) || 0)
      : currentLineIndex.value
    let episodeIndex = route.query.episodeIndex !== undefined
      ? Math.max(0, Number(route.query.episodeIndex) || 0)
      : currentEpisodeIndex.value

    // 未在 URL 上明确指定选集时，优先按观看历史恢复到上次播放的集数与进度
    if (route.query.lineIndex === undefined && route.query.episodeIndex === undefined) {
      const historyEntry = videoStore.viewingHistory.find(
        item => item.id === detailId && item.sourceId === sourceRef.id,
      )
      if (historyEntry && lines[historyEntry.lineIndex]?.[historyEntry.episodeIndex]) {
        lineIndex = historyEntry.lineIndex
        episodeIndex = historyEntry.episodeIndex
      }
    }

    const pendingResume = pendingResourceResume.value
    const canResumeFromSwitch = pendingResume
      && pendingResume.sourceId === sourceRef.id
      && pendingResume.detailId === detailId
      && pendingResume.lineIndex === lineIndex
      && pendingResume.episodeIndex === episodeIndex
    if (pendingResume && !canResumeFromSwitch) pendingResourceResume.value = null

    const url = lines[lineIndex]?.[episodeIndex]?.url || lines[0]?.[0]?.url || ''
    if (!url) {
      pendingResourceResume.value = null
      detailError.value = '未获取到有效的播放地址，请返回选择其他线路'
      return
    }

    // 校验通过后再一次性提交所有状态，避免播放器组件在半成品状态下渲染
    currentDetail.value = detail
    playLines.value = lines
    currentLineIndex.value = lineIndex
    currentEpisodeIndex.value = episodeIndex
    playUrl.value = url

    videoStore.setCurrentDetail(detail)
    videoStore.setCurrentSourceRef(sourceRef)
    videoStore.setCurrentEpisode({ lineIndex, episodeIndex, url })

    const savedProgress = videoStore.getProgress(progressKey.value)
    resumeTime.value = canResumeFromSwitch
      ? pendingResume.currentTime
      : savedProgress?.currentTime > 5
        ? savedProgress.currentTime
        : 0
    if (canResumeFromSwitch) pendingResourceResume.value = null

    await loadDanmaku()
  } catch (error) {
    if (requestId !== detailRequestId) return
    pendingResourceResume.value = null
    console.error(error)
    detailError.value = error?.message || '加载详情失败，请检查网络或数据源'
  } finally {
    if (requestId === detailRequestId) detailLoading.value = false
  }
}

async function submitPassword(password) {
  const ok = await authStore.submitPassword(password)
  if (ok) {
    await loadDetail()
  }
}

function selectEpisode(lineIndex, episodeIndex, url) {
  if (watchRoom.active && !watchRoom.isOwner) return
  currentLineIndex.value = lineIndex
  currentEpisodeIndex.value = episodeIndex
  playUrl.value = url
  videoStore.setCurrentEpisode({ lineIndex, episodeIndex, url })
  const savedProgress = videoStore.getProgress(progressKey.value)
  resumeTime.value = savedProgress?.currentTime > 5 ? savedProgress.currentTime : 0
  playerKey.value += 1
  if (watchRoom.isOwner) watchRoom.send({type:'change_episode',content:{...watchRoom.state.content,lineIndex,episodeIndex,episodeLabel:currentEpisodeLabel.value},playback:{state:'playing',position:resumeTime.value,playbackRate:playbackRate.value}})
  loadDanmaku()
  // 切集是关键节点：登录状态下立即把上一集进度和选集信息写入云端
  notifySync('episode')
}

// 记录每一集已尝试过的线路，播放失败时自动切到还没试过的 m3u8 直链线路；
// 用 Map 按集号隔离，天然避免同一集反复横跳成死循环。
const triedLinesByEpisode = new Map()

function handlePlayerError() {
  const epIndex = currentEpisodeIndex.value
  let tried = triedLinesByEpisode.get(epIndex)
  if (!tried) {
    tried = new Set()
    triedLinesByEpisode.set(epIndex, tried)
  }
  tried.add(currentLineIndex.value)

  const altIndex = playLines.value.findIndex(
    (line, idx) => !tried.has(idx) && /\.m3u8(\?|$)/i.test(line?.[epIndex]?.url || ''),
  )
  if (altIndex !== -1) {
    showToast('当前线路无法播放，已自动切换线路', 'warning')
    selectEpisode(altIndex, epIndex, playLines.value[altIndex][epIndex].url)
    return
  }
  showToast('该线路无法播放，请手动切换其他线路试试', 'error')
}

function playNext(force = false) {
  const line = playLines.value[currentLineIndex.value] || []
  if (currentEpisodeIndex.value + 1 >= line.length) return
  // 播放结束自动连播受「自动播放下一集」开关控制；
  // 播放器上的「下一集」按钮是用户主动点击，不受该开关限制。
  if (!force && !autoplayEnabled.value) return
  selectEpisode(currentLineIndex.value, currentEpisodeIndex.value + 1, line[currentEpisodeIndex.value + 1].url)
}

function handleTimeUpdate(payload) {
  if (!progressKey.value) return
  videoStore.setProgress(progressKey.value, payload)
  // 记录房主进度最后一次真正推进的时刻，区分「缓冲卡住」和「正常播放」
  const currentTime = Number(payload?.currentTime)
  if (Number.isFinite(currentTime) && currentTime !== lastHostTime) {
    lastHostTime = currentTime
    lastHostAdvanceAt = Date.now()
  }
}

function localPlayback() {
  const video = getPlayer()?.video
  return {state:video && !video.paused ? 'playing' : 'paused', position:video?.currentTime || 0, playbackRate:video?.playbackRate || 1}
}
function publish(type) {
  if (watchRoom.connected && watchRoom.isOwner && getPlayer()?.video?.readyState) {
    watchRoom.send({type, playback:localPlayback()})
    if (type === 'play') lastPlayPublishAt = Date.now()
  }
}
function handlePlayerPlay() { publish('play') }
function handlePlayerPlaying(payload) {
  // 解码后的真实分辨率比 m3u8 声明更准，回填给搜索卡片的画质缓存
  qualityStore.recordPlayback(
    currentDetail.value?.sourceId || route.query.sourceId,
    currentDetail.value?.id || route.query.detailId,
    payload?.height,
  )
  if (!watchRoom.active || !watchRoom.isOwner) return
  // 普通播放时 video:play 已经上报过，video:playing 紧接着触发，1 秒内不重复发；
  // 缓冲卡住后恢复只会触发 video:playing，这里用恢复时的真实 currentTime 补一次锚点。
  if (Date.now() - lastPlayPublishAt < 1000) return
  publish('play')
}
function handlePlayerPause() { notifySync('pause'); publish('pause') }
function handlePlayerSeeked() { notifySync('seek'); publish('seek') }
function manualSync() {
  forceSync=true; blockedPlay=false; watchRoom.send({type:'manual_sync'}); followRoom()
}
function followRoom() {
  const room=watchRoom.state, video=getPlayer()?.video
  if (!room || !watchRoom.connected || !video?.readyState || video.seeking || !detailMatchesRoute.value) return
  const c=room.content
  if(c.sourceId!==currentDetail.value.sourceId || String(c.detailId)!==String(currentDetail.value.id) || c.lineIndex!==currentLineIndex.value || c.episodeIndex!==currentEpisodeIndex.value) return
  const p=room.playback
  const now=Date.now()
  const target=computeTargetPosition(p,now,watchRoom.clockOffset)
  drift.value=target-video.currentTime
  if(watchRoom.isOwner && !forceSync) {
    // 房主卡在缓冲里时 currentTime 停滞，而 target 按墙钟继续往前走。
    // 此时若继续 re-anchor，会把停滞位置当新锚点反复发给成员，造成成员来回
    // 重播一小段 + IM 刷「播放/暂停」。恢复播放由 video:playing 事件补锚。
    const stalled=isHostStalled({paused:video.paused,currentTime:video.currentTime,lastAdvanceAt:lastHostAdvanceAt,now})
    if(shouldReanchor({drift:drift.value,effectiveAt:p.effectiveAt,now,clockOffset:watchRoom.clockOffset,stalled,forceSync})) publish(video.paused?'pause':'play')
    return
  }
  if(shouldSeek({drift:drift.value,forceSync,paused:p.state==='paused',now,lastSeek,readyState:video.readyState})) {
    lastSeek=now; video.currentTime=Math.min(video.duration || Infinity,Math.max(0,target)); drift.value=0
  }
  forceSync=false
  const rate=computePlaybackRate({state:p.state,drift:drift.value,baseRate:p.playbackRate})
  if(Math.abs(video.playbackRate-rate)>.001) video.playbackRate=rate
  if(p.state==='paused' && !video.paused) video.pause()
  if(p.state==='playing' && video.paused && !blockedPlay) {
    blockedPlay=true
    video.play().then(()=>{blockedPlay=false}).catch(()=>{blockedPlay=false; showToast('点击同步进度开始跟播')})
  }
}

function updateSkipProfile(payload) {
  if (!skipKey.value) return
  videoStore.setSkipProfile(skipKey.value, {
    ...skipProfile.value,
    ...payload,
  })
}

function updateSkipDuration(field, value) {
  updateSkipProfile({ [field]: value })
}

async function loadDanmaku() {
  if (!currentDetail.value) return
  await danmakuStore.autoLoad(
    sourceStore.selectedDanmuHost,
    currentDetail.value.title || currentDetail.value.vod_name,
    currentEpisodeIndex.value,
  )
}

function playPrevious() {
  const line = playLines.value[currentLineIndex.value] || []
  if (currentEpisodeIndex.value <= 0) return
  selectEpisode(currentLineIndex.value, currentEpisodeIndex.value - 1, line[currentEpisodeIndex.value - 1].url)
}

function onKeydown(event) {
  const target = event.target
  if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
  // 播放器锁屏时连页面级快捷键也一并禁用，避免绕过锁屏切集/跳转
  if (playerHostRef.value?.getPlayer?.()?.isLock) return
  if (event.altKey && event.key === 'ArrowRight') {
    playNext()
    event.preventDefault()
  }
  if (event.altKey && event.key === 'ArrowLeft') {
    playPrevious()
    event.preventDefault()
  }
}

function onRemoteAction(event) {
  const action = event.detail?.action
  if (action === 'playPause') {
    playerHostRef.value?.togglePlay()
    event.preventDefault()
  }
  if (action === 'left') {
    playerHostRef.value?.seekBy(-10)
    event.preventDefault()
  }
  if (action === 'right') {
    playerHostRef.value?.seekBy(10)
    event.preventDefault()
  }
  if (action === 'next') {
    playNext()
    event.preventDefault()
  }
  if (action === 'previous') {
    playPrevious()
    event.preventDefault()
  }
  if (action === 'back') {
    goHome()
    event.preventDefault()
  }
}

watch(() => [route.query.sourceId,route.query.detailId,route.query.lineIndex,route.query.episodeIndex], (next,prev) => {
  if(prev && next.every((v,i)=>v===prev[i])) return
  closeResourceModal(); loadDetail()
}, { immediate:true })
watch(() => [route.query.roomId, watchRoomEnabled.value, accountStore.status], ([id, enabled]) => {
  if (!id || !enabled) return
  if (accountStore.isAuthed) watchRoom.connect(String(id)).catch(e=>{watchRoom.error=e.message})
  else if (accountStore.status === 'guest') accountStore.openLogin()
}, {immediate:true})
watch(() => watchRoom.state, room => {
  if(!room || watchRoom.isOwner) return
  const c=room.content
  if(String(route.query.sourceId)!==c.sourceId || String(route.query.detailId)!==c.detailId || Number(route.query.lineIndex || 0)!==c.lineIndex || Number(route.query.episodeIndex || 0)!==c.episodeIndex) {
    blockedPlay=false; forceSync=true
    router.replace({name:'play',query:{...c,roomId:room.roomId}})
  } else followRoom()
})
const roomTimer=window.setInterval(followRoom,1000)
window.addEventListener('keydown', onKeydown)
window.addEventListener('beartv:remote-action', onRemoteAction)

onBeforeUnmount(() => {
  clearInterval(roomTimer)
  if (watchRoom.active) watchRoom.leave()
  saveAutoplay()
  resourceAbortController?.abort()
  resourceRequestId += 1
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beartv:remote-action', onRemoteAction)
  // 离开播放页时立即把最后的进度送去云端（未登录时为空操作）
  void flushNow('leave')
})
</script>
