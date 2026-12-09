<template>
  <main class="mx-auto flex min-h-[70vh] max-w-xl items-center px-4 py-8">
    <section class="bear-panel w-full p-6 text-center">
      <h1 class="text-xl font-extrabold text-ui-text">一起观看</h1>
      <p class="mt-3 text-sm font-medium text-ui-muted">{{ watchRoom.error || status }}</p>
      <button v-if="account.backendChecked && !account.isAuthed" class="mt-5 rounded-ui bg-gradient-to-r from-ui-accent to-ui-cyan px-4 py-2 text-sm font-bold text-ui-ink" type="button" @click="account.openLogin()">登录后加入房间</button>
      <button
        v-if="watchRoom.state?.content"
        class="mt-5 rounded-ui bg-gradient-to-r from-ui-accent to-ui-cyan px-5 py-3 text-sm font-bold text-ui-ink"
        type="button"
        @click="enterPlayback"
      >
        进入房间播放
      </button>
    </section>
  </main>
</template>

<script setup>
import { computed, watch, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWatchRoomStore } from '@/stores/watchRoomStore'
import { useAccountStore } from '@/stores/accountStore'
import { roomsEnabled } from '@/services/backendCapabilities'

const route = useRoute()
const router = useRouter()
const watchRoom = useWatchRoomStore()
const account = useAccountStore()
const entering = ref(false)
const invite = location.hash.slice(1) || String(route.query.invite || '')
let attempted = false
const status = computed(() => !account.isAuthed ? '请先登录账号再加入房间' : watchRoom.connected ? '房间已连接，正在获取播放内容...' : '正在连接房间...')

watch(() => [account.backendChecked, account.isAuthed, roomsEnabled.value], () => {
  if (!account.backendChecked) return
  if (!account.isAuthed) { attempted = false; account.openLogin(); return }
  if (!roomsEnabled.value || attempted) return
  attempted = true
  watchRoom.connect(String(route.params.roomId || ''), invite).catch(e => { watchRoom.error = e.message })
}, { immediate: true })
if (route.query.invite) {
  const { invite: ignored, ...query } = route.query
  void router.replace({ query, hash: `#${invite}` })
}

function enterPlayback() {
  entering.value = true
  const content = watchRoom.state.content
  router.push({
    name: 'play',
    query: {
      sourceId: content.sourceId,
      sourceName: content.sourceName,
      detailId: content.detailId,
      lineIndex: String(content.lineIndex),
      episodeIndex: String(content.episodeIndex),
      roomId: watchRoom.roomId,

    },
  })
}
onBeforeUnmount(() => { if (!entering.value) watchRoom.disconnect() })
</script>
