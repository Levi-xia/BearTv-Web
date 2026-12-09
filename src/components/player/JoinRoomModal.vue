<template>
  <BearModal :open="open" title="加入一起观看" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm font-medium leading-6 text-ui-muted">粘贴邀请链接，或填写房间 ID 和邀请令牌。PWA 会在应用内打开房间。</p>
      <input v-model="link" class="ui-input" placeholder="邀请链接，例如 /watch-room/..." />
      <div class="grid gap-3 sm:grid-cols-2">
        <input v-model="roomId" class="ui-input" placeholder="房间 ID" />
        <input v-model="invite" class="ui-input" placeholder="邀请令牌" />
      </div>
      <button
        type="button"
        class="flex min-h-10 w-full items-center justify-center rounded-ui border border-white/[0.10] bg-white/[0.045] px-4 py-2 text-xs font-semibold text-ui-muted transition hover:bg-white/[0.075] hover:text-ui-text"
        @click="clearFields"
      >
        清空输入
      </button>
      <p v-if="error" class="text-sm font-semibold text-ui-danger">{{ error }}</p>
      <BearButton full :disabled="joining" @click="join">进入房间</BearButton>
    </div>
  </BearModal>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'

defineProps({ open: Boolean })
const emit = defineEmits(['close'])
const router = useRouter()
const link = ref('')
const roomId = ref('')
const invite = ref('')
const error = ref('')
const joining = ref(false)

function clearFields() {
  link.value = ''
  roomId.value = ''
  invite.value = ''
  error.value = ''
}

function parseLink() {
  if (!link.value.trim()) return
  try {
    const url = new URL(link.value.trim(), location.origin)
    const match = url.pathname.match(/\/watch-room\/([a-f0-9]{32})$/)
    if (!match) throw new Error('邀请链接格式不正确')
    roomId.value = match[1]
    invite.value = url.hash.slice(1) || url.searchParams.get('invite') || ''
  } catch (nextError) {
    error.value = nextError.message
  }
}

async function join() {
  parseLink()
  error.value = ''
  if (!/^[a-f0-9]{32}$/.test(roomId.value) || !invite.value) {
    error.value = '请填写有效的房间 ID 和邀请令牌'
    return
  }
  joining.value = true
  try {
    emit('close')
    await router.push({ name: 'watch-room', params: { roomId: roomId.value }, query: { invite: invite.value } })
  } catch (nextError) {
    error.value = nextError.message || '进入房间失败'
  } finally {
    joining.value = false
  }
}
</script>
