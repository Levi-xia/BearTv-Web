<template>
  <BearModal :open="accountStore.adminOpen" title="账号管理" @close="close">
    <div class="space-y-5">
      <div class="rounded-3xl bg-white/70 p-4">
        <p class="text-sm font-black text-brown">新建普通账号</p>
        <form class="mt-3 space-y-3" @submit.prevent="submitCreate">
          <div class="grid gap-3 sm:grid-cols-2">
            <input
              v-model="createName"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              class="h-11 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-sm font-bold text-brown outline-none"
              placeholder="用户名（3-32 位字母/数字/_-）"
            />
            <input
              v-model="createPassword"
              type="password"
              autocomplete="new-password"
              class="h-11 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-sm font-bold text-brown outline-none"
              placeholder="初始密码（至少 6 位）"
            />
          </div>
          <div class="flex justify-end gap-3">
            <BearButton type="submit" class="h-9 px-4 text-xs" :disabled="creating">
              {{ creating ? '创建中...' : '创建账号' }}
            </BearButton>
          </div>
        </form>
        <p v-if="createError" class="mt-2 text-xs font-bold text-[#b84f4f]">{{ createError }}</p>
      </div>

      <div>
        <div class="mb-2 flex items-center justify-between">
          <p class="text-sm font-black text-brown">账号列表（{{ users.length }}）</p>
          <button class="text-xs font-black text-brown-soft underline" type="button" :disabled="loading" @click="loadUsers">
            {{ loading ? '加载中...' : '刷新' }}
          </button>
        </div>

        <p v-if="listError" class="mb-2 text-xs font-bold text-[#b84f4f]">{{ listError }}</p>

        <div v-if="users.length" class="space-y-2">
          <div
            v-for="item in users"
            :key="item.id"
            class="rounded-3xl bg-white/70 p-3"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-sm font-black text-brown">{{ item.username }}</span>
              <span class="rounded-full bg-honey px-2 py-0.5 text-[10px] font-black text-brown">
                {{ item.role === 'admin' ? '管理员' : '普通账号' }}
              </span>
              <span
                v-if="item.disabled"
                class="rounded-full bg-[#fde8e6] px-2 py-0.5 text-[10px] font-black text-[#b84f4f]"
              >已停用</span>
              <span v-if="item.id === accountStore.user?.id" class="text-[10px] font-black text-brown-soft">当前账号</span>
              <span class="ml-auto text-[10px] font-bold text-brown-soft">{{ formatDate(item.createdAt) }}</span>
            </div>

            <div v-if="canManage(item)" class="mt-2 flex flex-wrap items-center justify-end gap-2">
              <button
                class="rounded-full border-2 border-white bg-white px-3 py-1 text-[11px] font-black text-brown-soft transition hover:border-[#c47d2c] hover:text-brown"
                type="button"
                :disabled="busyId === item.id"
                @click="toggleDisabled(item)"
              >
                {{ item.disabled ? '启用' : '停用' }}
              </button>
              <button
                class="rounded-full border-2 border-white bg-white px-3 py-1 text-[11px] font-black text-brown-soft transition hover:border-[#c47d2c] hover:text-brown"
                type="button"
                :disabled="busyId === item.id"
                @click="toggleReset(item)"
              >
                重置密码
              </button>
              <button
                class="rounded-full border-2 border-white bg-white px-3 py-1 text-[11px] font-black transition"
                :class="confirmDeleteId === item.id ? 'border-[#b84f4f] text-[#b84f4f]' : 'text-brown-soft hover:border-[#b84f4f] hover:text-[#b84f4f]'"
                type="button"
                :disabled="busyId === item.id"
                @click="remove(item)"
              >
                {{ confirmDeleteId === item.id ? '再次点击确认删除' : '删除' }}
              </button>
            </div>

            <form v-if="resetTargetId === item.id" class="mt-2 flex gap-2" @submit.prevent="submitReset(item)">
              <input
                v-model="resetPasswordValue"
                type="password"
                autocomplete="new-password"
                class="h-9 min-w-0 flex-1 rounded-full border-2 border-[#c47d2c] bg-white px-3 text-xs font-bold text-brown outline-none"
                placeholder="新密码（至少 6 位）"
              />
              <BearButton type="submit" class="h-9 shrink-0 px-3 text-[11px]" :disabled="busyId === item.id">
                保存
              </BearButton>
            </form>
          </div>
        </div>

        <p v-else-if="!loading" class="rounded-3xl bg-white/60 p-4 text-sm text-brown-soft">暂无账号。</p>
      </div>

      <p class="text-[11px] font-bold leading-relaxed text-brown-soft">
        管理员账号不能在这里被停用或删除；如需调整请使用账号本人登录后修改密码。
      </p>
    </div>
  </BearModal>
</template>

<script setup>
import { ref, watch } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'
import { useAccountStore } from '@/stores/accountStore'
import { useToast } from '@/composables/useToast'

const accountStore = useAccountStore()
const { showToast } = useToast()

const users = ref([])
const loading = ref(false)
const listError = ref('')
const busyId = ref('')

const createName = ref('')
const createPassword = ref('')
const creating = ref(false)
const createError = ref('')

const resetTargetId = ref('')
const resetPasswordValue = ref('')
const confirmDeleteId = ref('')

watch(() => accountStore.adminOpen, open => {
  if (!open) return
  resetForms()
  void loadUsers()
  accountStore.refreshGuestImportable()
})

function resetForms() {
  createName.value = ''
  createPassword.value = ''
  createError.value = ''
  listError.value = ''
  resetTargetId.value = ''
  resetPasswordValue.value = ''
  confirmDeleteId.value = ''
}

function close() {
  accountStore.adminOpen = false
}

function canManage(item) {
  return item.role !== 'admin' && item.id !== accountStore.user?.id
}

function formatDate(ts) {
  const value = Number(ts) || 0
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function loadUsers() {
  if (loading.value) return
  loading.value = true
  listError.value = ''
  try {
    users.value = await accountStore.fetchUsers()
  } catch (err) {
    listError.value = err?.message || '账号列表加载失败'
  } finally {
    loading.value = false
  }
}

async function submitCreate() {
  if (creating.value) return
  createError.value = ''
  const name = createName.value.trim()
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(name)) {
    createError.value = '用户名需为 3-32 位字母、数字、下划线或短横线'
    return
  }
  if (createPassword.value.length < 6) {
    createError.value = '初始密码至少 6 位'
    return
  }
  creating.value = true
  try {
    await accountStore.createUser({
      username: name,
      password: createPassword.value,
      role: 'user',
    })
    createName.value = ''
    createPassword.value = ''
    showToast('账号已创建', 'info')
    await loadUsers()
  } catch (err) {
    createError.value = err?.message || '创建账号失败'
  } finally {
    creating.value = false
  }
}

async function toggleDisabled(item) {
  if (busyId.value) return
  busyId.value = item.id
  try {
    await accountStore.updateUser(item.id, { disabled: !item.disabled })
    await loadUsers()
  } catch (err) {
    listError.value = err?.message || '操作失败'
  } finally {
    busyId.value = ''
  }
}

function toggleReset(item) {
  confirmDeleteId.value = ''
  resetTargetId.value = resetTargetId.value === item.id ? '' : item.id
  resetPasswordValue.value = ''
}

async function submitReset(item) {
  if (busyId.value) return
  if (resetPasswordValue.value.length < 6) {
    listError.value = '新密码至少 6 位'
    return
  }
  busyId.value = item.id
  listError.value = ''
  try {
    await accountStore.resetUserPassword(item.id, resetPasswordValue.value)
    resetTargetId.value = ''
    resetPasswordValue.value = ''
    showToast('密码已重置，该账号的登录状态已全部失效', 'info')
  } catch (err) {
    listError.value = err?.message || '重置密码失败'
  } finally {
    busyId.value = ''
  }
}

async function remove(item) {
  if (busyId.value) return
  if (confirmDeleteId.value !== item.id) {
    confirmDeleteId.value = item.id
    resetTargetId.value = ''
    return
  }
  busyId.value = item.id
  listError.value = ''
  try {
    await accountStore.deleteUser(item.id)
    confirmDeleteId.value = ''
    showToast('账号已删除', 'info')
    await loadUsers()
  } catch (err) {
    listError.value = err?.message || '删除失败'
  } finally {
    busyId.value = ''
  }
}
</script>
