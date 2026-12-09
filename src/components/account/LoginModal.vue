<template>
  <BearModal :open="accountStore.loginOpen" title="登录" @close="accountStore.closeLogin()">
    <div v-if="!accountStore.backendChecked" class="space-y-4">
      <p class="text-sm font-bold text-brown-soft">正在检测云端账号服务...</p>
    </div>
    <div v-else-if="!accountStore.accountReady" class="space-y-4">
      <p class="rounded-3xl bg-[#fff0ee] px-4 py-3 text-sm font-bold leading-6 text-[#b84f4f]">
        {{ unavailableText }}
      </p>
      <p class="text-xs font-bold leading-relaxed text-brown-soft">
        登录服务由统一后端提供，当前网站可以部署在 Pages、Vercel 或 NAS。
        后端不可用时，仍可使用本机观看记录。
      </p>
      <div class="flex flex-wrap justify-end gap-3">
        <BearButton variant="soft" :disabled="accountStore.busy" @click="accountStore.closeLogin()">关闭</BearButton>
        <BearButton :disabled="accountStore.busy" @click="accountStore.recheck()">
          {{ accountStore.busy ? '检测中...' : '重新检测' }}
        </BearButton>
      </div>
    </div>
    <form v-else class="space-y-4" @submit.prevent="submit">
      <p class="text-sm leading-6 text-brown-soft">登录后使用独立的云端观看记录，可在其他设备续播。默认保持登录 7 天，到期后需重新登录。</p>

      <label class="block text-sm font-black text-brown">
        用户名
        <input
          v-model="username"
          type="text"
          autocomplete="username"
          autocapitalize="off"
          spellcheck="false"
          class="mt-1 h-12 w-full rounded-full border-4 border-[#c47d2c] bg-white/85 px-5 text-base font-bold text-brown outline-none"
          placeholder="请输入用户名"
        />
      </label>

      <label class="block text-sm font-black text-brown">
        密码
        <input
          v-model="password"
          type="password"
          autocomplete="current-password"
          class="mt-1 h-12 w-full rounded-full border-4 border-[#c47d2c] bg-white/85 px-5 text-base font-bold text-brown outline-none"
          placeholder="请输入密码"
          @keyup.enter="submit"
        />
      </label>

      <p v-if="formError" class="text-sm font-bold text-[#b84f4f]">{{ formError }}</p>
      <p v-if="accountStore.error" class="text-sm font-bold text-[#b84f4f]">{{ accountStore.error }}</p>

      <div class="flex flex-wrap justify-end gap-3">
        <BearButton variant="soft" :disabled="accountStore.busy" @click="accountStore.closeLogin()">取消</BearButton>
        <BearButton type="submit" :disabled="accountStore.busy">
          {{ accountStore.busy ? '处理中...' : '登录' }}
        </BearButton>
      </div>
    </form>
  </BearModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'
import { useAccountStore } from '@/stores/accountStore'

const accountStore = useAccountStore()

const username = ref('')
const password = ref('')
const formError = ref('')

const unavailableText = computed(() => accountStore.backendMessage() || '云端账号暂不可用')

watch(() => accountStore.loginOpen, open => {
  if (!open) return
  formError.value = ''
  password.value = ''
})

async function submit() {
  if (accountStore.busy) return
  formError.value = ''
  const name = username.value.trim()
  if (!name) {
    formError.value = '请输入用户名'
    return
  }
  if (!password.value) {
    formError.value = '请输入密码'
    return
  }
  await accountStore.login(name, password.value)
}
</script>
