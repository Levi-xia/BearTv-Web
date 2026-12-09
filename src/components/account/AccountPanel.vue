<template>
  <BearModal :open="accountStore.panelOpen" title="账号" @close="accountStore.panelOpen = false">
    <div class="space-y-5">
      <div class="flex items-center gap-3 rounded-3xl bg-white/70 p-4">
        <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-honey text-lg font-black uppercase text-brown">
          {{ initial }}
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-base font-black text-brown">{{ accountStore.displayName }}</p>
          <p class="mt-0.5 text-xs font-bold text-brown-soft">
            {{ accountStore.isAdmin ? '管理员账号' : '普通账号' }}
            <span v-if="createdAtText"> · 创建于 {{ createdAtText }}</span>
          </p>
        </div>
        <span class="shrink-0 rounded-full bg-[#e8f6e6] px-3 py-1 text-[11px] font-black text-[#4a7a3d]">云端已连接</span>
      </div>

      <div class="rounded-3xl bg-white/70 p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-black text-brown">播放进度同步</p>
            <p class="mt-1 text-xs font-bold leading-relaxed text-brown-soft">
              登录后观看记录与播放进度只保存在云端。播放中按此间隔同步一次，暂停、切集、退出时会立即同步。
            </p>
          </div>
          <select
            :value="accountStore.syncIntervalSeconds"
            class="h-10 shrink-0 rounded-full border-2 border-[#c47d2c] bg-white px-3 text-xs font-black text-brown outline-none"
            @change="accountStore.setSyncInterval(Number($event.target.value))"
          >
            <option v-for="seconds in accountStore.syncIntervalOptions" :key="seconds" :value="seconds">
              {{ seconds }} 秒
            </option>
          </select>
        </div>
        <p class="mt-3 text-xs font-bold text-brown-soft">{{ syncText }}</p>
      </div>

      <div v-if="accountStore.guestImportable" class="rounded-3xl bg-[#fff6e0] p-4">
        <p class="text-sm font-black text-brown">本机还有未登录时的记录</p>
        <p class="mt-1 text-xs font-bold leading-relaxed text-brown-soft">
          检测到本机保存了 {{ accountStore.guestHistoryCount }} 条游客记录，可以一次性合并到当前账号（不会删除本机数据）。
        </p>
        <div class="mt-3 flex justify-end gap-2">
          <BearButton class="h-9 px-4 text-xs" :disabled="accountStore.busy" @click="importGuest">
            {{ accountStore.busy ? '导入中...' : '导入到云端' }}
          </BearButton>
        </div>
      </div>

      <div class="rounded-3xl bg-white/70 p-4">
        <div class="flex items-center justify-between gap-3">
          <p class="text-sm font-black text-brown">修改密码</p>
          <button
            class="text-xs font-black text-brown-soft underline"
            type="button"
            @click="togglePasswordForm"
          >
            {{ passwordOpen ? '收起' : '修改' }}
          </button>
        </div>
        <form v-if="passwordOpen" class="mt-3 space-y-3" @submit.prevent="submitPassword">
          <input
            v-model="currentPassword"
            type="password"
            autocomplete="current-password"
            class="h-11 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-sm font-bold text-brown outline-none"
            placeholder="当前密码"
          />
          <input
            v-model="newPassword"
            type="password"
            autocomplete="new-password"
            class="h-11 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-sm font-bold text-brown outline-none"
            placeholder="新密码（至少 6 位）"
          />
          <input
            v-model="confirmPassword"
            type="password"
            autocomplete="new-password"
            class="h-11 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-sm font-bold text-brown outline-none"
            placeholder="确认新密码"
          />
          <p v-if="passwordError" class="text-xs font-bold text-[#b84f4f]">{{ passwordError }}</p>
          <div class="flex justify-end">
            <BearButton type="submit" class="h-9 px-4 text-xs" :disabled="accountStore.busy">
              {{ accountStore.busy ? '保存中...' : '保存' }}
            </BearButton>
          </div>
        </form>
      </div>

      <p v-if="accountStore.error && !passwordOpen" class="text-xs font-bold text-[#b84f4f]">{{ accountStore.error }}</p>

      <div class="flex flex-wrap justify-between gap-3">
        <BearButton v-if="accountStore.isAdmin" variant="soft" class="text-xs" @click="accountStore.openAdmin()">
          账号管理
        </BearButton>
        <span v-else />
        <BearButton variant="soft" class="text-xs text-[#b84f4f]" :disabled="accountStore.busy" @click="logout">
          {{ accountStore.busy ? '退出中...' : '退出登录' }}
        </BearButton>
      </div>
    </div>
  </BearModal>
</template>

<script setup>
import { computed, ref } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'
import { useAccountStore } from '@/stores/accountStore'
import { useToast } from '@/composables/useToast'

const accountStore = useAccountStore()
const { showToast } = useToast()

const initial = computed(() => (accountStore.user?.username || '?').slice(0, 1))
const createdAtText = computed(() => {
  const ts = accountStore.user?.createdAt
  if (!ts) return ''
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
})

const syncText = computed(() => {
  const status = accountStore.syncStatus
  if (status.pending) return '有新的进度待同步，播放暂停或退出时会立即写入云端。'
  if (!status.lastPushAt) return '尚未产生新的播放进度。'
  const time = new Date(status.lastPushAt)
  const label = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}:${String(time.getSeconds()).padStart(2, '0')}`
  return `最近同步：${label}${status.lastError ? `（${status.lastError}）` : ''}`
})

const passwordOpen = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordError = ref('')

function togglePasswordForm() {
  passwordOpen.value = !passwordOpen.value
  passwordError.value = ''
  accountStore.error = ''
  if (!passwordOpen.value) {
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  }
}

async function submitPassword() {
  if (accountStore.busy) return
  passwordError.value = ''
  if (!currentPassword.value) {
    passwordError.value = '请输入当前密码'
    return
  }
  if (newPassword.value.length < 6) {
    passwordError.value = '新密码至少 6 位'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = '两次输入的新密码不一致'
    return
  }
  const ok = await accountStore.changePassword(currentPassword.value, newPassword.value)
  if (!ok) {
    passwordError.value = accountStore.error || '修改密码失败'
    return
  }
  showToast('密码已更新，其他设备需要重新登录', 'info')
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  passwordOpen.value = false
}

async function importGuest() {
  const ok = await accountStore.importGuestData()
  if (ok) showToast('本机记录已合并到云端', 'info')
  else if (accountStore.error) showToast(accountStore.error, 'error')
}

async function logout() {
  await accountStore.logout()
  showToast('已退出登录，切换为本机记录模式', 'info')
}
</script>
