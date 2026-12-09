<template>
  <div class="room-chat-root">
    <div class="room-chat-bubbles" aria-live="polite">
      <div
        v-for="item in visibleMessages"
        :key="item.key"
        class="room-chat-bubble"
        :class="bubbleClass(item)"
        :data-expired="item.expired ? 'true' : 'false'"
      >
        <span v-if="item.message.kind === 'chat'" class="room-chat-text"><span class="room-chat-name">{{ item.message.name }}:</span>{{ item.message.text }}</span>
        <span v-else class="room-chat-text"><span class="room-chat-sys-prefix">系统:</span>{{ item.message.text }}</span>
      </div>
    </div>

    <div v-if="composerOpen" class="room-chat-composer" @click.stop @pointerdown.stop>
      <div class="room-chat-input-row">
        <input
          ref="inputRef"
          v-model="draft"
          class="room-chat-input"
          type="text"
          maxlength="50"
          placeholder="说点什么…（最多 50 字）"
          @keydown.enter.prevent="submit"
          @keydown.esc.stop="close"
        />
        <button class="room-chat-send" type="button" :disabled="!draft.trim()" @click="submit">发送</button>
      </div>
      <div class="room-chat-emojis">
        <button
          v-for="emoji in emojis"
          :key="emoji"
          class="room-chat-emoji"
          type="button"
          @click="sendEmoji(emoji)"
        >{{ emoji }}</button>
      </div>
    </div>

    <button
      class="room-chat-toggle"
      :class="{ 'is-open': composerOpen }"
      type="button"
      :aria-label="composerOpen ? '关闭聊天' : '打开聊天'"
      @click.stop="toggle"
      @pointerdown.stop
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
      <span v-if="unread" class="room-chat-badge">{{ unread > 9 ? '9+' : unread }}</span>
    </button>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useWatchRoomStore } from '@/stores/watchRoomStore'

const props = defineProps({
  memberId: { type: String, default: '' },
})

const watchRoom = useWatchRoomStore()
const emojis = ['👍', '😂', '❤️', '🎉', '😮', '😢', '🙏', '👏']
const BUBBLE_TTL = 6000

const composerOpen = ref(false)
const draft = ref('')
const inputRef = ref(null)
const now = ref(Date.now())
let timer = window.setInterval(() => { now.value = Date.now() }, 1000)

const typed = computed(() =>
  watchRoom.messages.map((message, index) => ({
    key: `${index}-${message.createdAt}`,
    message,
    own: message.memberId === props.memberId,
    // 清屏时超过 TTL 的气泡淡出；DOM 保留最近 5 条，控制栏出现时重新常驻
    expired: now.value - message.createdAt >= BUBBLE_TTL,
  })),
)

// 最近 5 条常驻 DOM。清屏时新消息弹一下、几秒后淡出（data-expired 驱动）；
// 控制栏出现时 CSS 让它们全部常驻显示，不再淡出。
const visibleMessages = computed(() => typed.value.slice(-5))

const unread = computed(() =>
  typed.value.filter(item => !item.own && item.message.kind === 'chat' && now.value - item.message.createdAt < BUBBLE_TTL).length,
)

function bubbleClass(item) {
  if (item.message.kind === 'system') return 'is-system'
  return item.own ? 'is-own' : 'is-other'
}

function toggle() {
  composerOpen.value = !composerOpen.value
  if (composerOpen.value) nextTick(() => inputRef.value?.focus())
}

function close() {
  composerOpen.value = false
}

function submit() {
  const text = draft.value.trim()
  if (!text) return
  watchRoom.sendChat(text)
  draft.value = ''
  // 发送后自动收起输入框，回到只看气泡的清爽状态
  close()
}

function sendEmoji(emoji) {
  watchRoom.sendChat(emoji)
  // 表情是点一下即发，同样收起输入框
  close()
}

// 房间切换/离开时复位输入状态，避免把上一房间的草稿带进新房
watch(() => watchRoom.roomId, () => {
  composerOpen.value = false
  draft.value = ''
})

onBeforeUnmount(() => clearInterval(timer))
</script>
