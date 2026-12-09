<template>
  <div class="space-y-5">
    <div class="rounded-3xl bg-white/70 p-4">
      <label class="flex items-center justify-between gap-4 text-left">
        <span>
          <span class="block text-sm font-black text-brown">网页全屏覆盖状态栏</span>
          <span class="mt-1 block text-xs font-bold text-brown-soft">iOS/iPad 网页全屏时使用黑色背景，PWA 下可延伸到状态栏区域</span>
        </span>
        <input
          v-model="fullscreenCoverEnabled"
          type="checkbox"
          class="h-6 w-6 shrink-0 accent-[#c47d2c]"
          @change="syncFullscreenCoverSetting"
        />
      </label>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <label class="flex items-center justify-between gap-4 text-left">
        <span>
          <span class="block text-sm font-black text-brown">弹幕省电模式</span>
          <span class="mt-1 block text-xs font-bold text-brown-soft">单集弹幕过多时按时间均匀抽稀，减少同屏计算量以降低耗电发热，防重叠效果不受影响</span>
        </span>
        <input
          v-model="danmakuPowerSaveEnabled"
          type="checkbox"
          class="h-6 w-6 shrink-0 accent-[#c47d2c]"
          @change="syncDanmakuPowerSave"
        />
      </label>
      <label v-if="danmakuPowerSaveEnabled" class="mt-3 flex items-center justify-between gap-3 border-t border-white/60 pt-3 text-left">
        <span class="text-xs font-bold text-brown-soft">同屏弹幕最高数量</span>
        <input
          v-model.number="danmakuSampleThreshold"
          type="number"
          :min="danmakuSampleThresholdMin"
          :max="danmakuSampleThresholdMax"
          step="500"
          inputmode="numeric"
          class="h-9 w-28 rounded-full border-2 border-[#c47d2c] bg-white px-3 text-center text-xs font-black text-brown outline-none"
          @change="syncDanmakuSampleThreshold"
        />
      </label>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <div class="mb-3 flex items-center justify-between">
        <label class="text-xs font-black text-brown">内置数据源（{{ sourceStore.selectedApis.length }}/{{ sourceStore.builtinApis.length }}）</label>
        <div class="flex gap-2">
          <button class="text-xs font-black text-brown-soft underline" @click="selectAllBuiltin">全选</button>
          <button class="text-xs font-black text-brown-soft underline" @click="clearAllBuiltin">清空</button>
        </div>
      </div>
      <div class="flex max-h-40 flex-wrap gap-2 overflow-auto bear-scrollbar pr-1">
        <button
          v-for="site in sourceStore.builtinApis"
          :key="site.id"
          class="rounded-full border-2 px-3 py-1 text-xs font-black transition"
          :class="sourceStore.selectedApis.includes(site.id) ? 'border-[#c47d2c] bg-honey text-brown' : 'border-white/80 bg-white text-brown-soft'"
          @click="sourceStore.toggleApi(site.id)"
        >
          {{ site.name }}
        </button>
      </div>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <div class="mb-3 flex items-center justify-between">
        <label class="text-xs font-black text-brown">自定义 API（{{ sourceStore.customApis.length }}/5）</label>
      </div>
      <div v-if="sourceStore.customApis.length" class="mb-3 space-y-2">
        <div
          v-for="(api, index) in sourceStore.customApis"
          :key="index"
          class="flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 text-xs font-bold text-brown-soft"
        >
          <div class="min-w-0">
            <p class="truncate text-brown">{{ api.name }}</p>
            <p class="truncate">ID: {{ api.id }}</p>
            <p class="truncate">{{ api.url }}</p>
          </div>
          <div class="flex shrink-0 gap-2">
            <button class="text-[#c47d2c]" @click="startEdit(index)">编辑</button>
            <button class="text-[#b84f4f]" @click="sourceStore.removeCustomApi(index)">删除</button>
          </div>
        </div>
      </div>
      <div class="space-y-2">
        <input v-model="form.id" placeholder="资源站 ID，例如 my_source" class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none" />
        <input v-model="form.name" placeholder="源名称" class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none" />
        <input v-model="form.url" placeholder="API 地址，如 https://example.com/api.php/provide/vod" class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none" />
        <input v-model="form.detail" placeholder="详情抓取地址（可选）" class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none" />
        <div class="flex gap-2">
          <BearButton class="h-9 flex-1 text-xs" @click="submitForm">{{ editingIndex === null ? '添加' : '保存' }}</BearButton>
          <BearButton v-if="editingIndex !== null" variant="soft" class="h-9 px-4 text-xs" @click="cancelEdit">取消</BearButton>
        </div>
        <p v-if="formError" class="text-xs text-[#b84f4f]">{{ formError }}</p>
      </div>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <label class="mb-3 block text-xs font-black text-brown">弹幕 Host</label>
      <div class="mb-3 space-y-2">
        <div
          v-for="(host, index) in sourceStore.danmuHosts"
          :key="host.id"
          class="flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 text-xs font-bold text-brown-soft"
        >
          <div class="min-w-0">
            <p class="truncate text-brown">{{ host.name }}{{ host.builtin ? '（内置）' : '' }}</p>
            <p class="truncate">{{ isDanmuHostVisible(host.id) ? host.baseUrl : '••••••••••••' }}</p>
          </div>
          <div class="flex shrink-0 gap-2">
            <VisibilityToggleButton
              :visible="isDanmuHostVisible(host.id)"
              class="h-7 w-7"
              @toggle="toggleDanmuHost(host.id)"
            />
            <button
              class="text-[#c47d2c]"
              :class="{ 'opacity-40': sourceStore.selectedDanmuHostId === host.id }"
              @click="sourceStore.selectDanmuHost(host.id)"
            >
              {{ sourceStore.selectedDanmuHostId === host.id ? '使用中' : '设为默认' }}
            </button>
            <button v-if="!host.builtin" class="text-[#b84f4f]" @click="sourceStore.removeDanmuHost(index)">删除</button>
          </div>
        </div>
      </div>
      <div class="space-y-2">
        <input v-model="hostForm.name" placeholder="Host 名称" class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none" />
        <div class="relative">
          <input
            v-model="hostForm.baseUrl"
            :type="danmakuBaseUrlVisible ? 'text' : 'password'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="Base URL，如 https://danmu.example.com"
            class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 pr-11 text-xs font-bold text-brown outline-none"
          />
          <VisibilityToggleButton
            :visible="danmakuBaseUrlVisible"
            class="absolute right-2 top-1/2 -translate-y-1/2"
            @toggle="danmakuBaseUrlVisible = !danmakuBaseUrlVisible"
          />
        </div>
        <div class="relative">
          <input
            v-model="hostForm.token"
            :type="danmakuTokenVisible ? 'text' : 'password'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="Token"
            class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 pr-11 text-xs font-bold text-brown outline-none"
          />
          <VisibilityToggleButton
            :visible="danmakuTokenVisible"
            class="absolute right-2 top-1/2 -translate-y-1/2"
            @toggle="danmakuTokenVisible = !danmakuTokenVisible"
          />
        </div>
        <BearButton class="h-9 w-full text-xs" @click="submitHostForm">添加弹幕 Host</BearButton>
        <p v-if="hostFormError" class="text-xs text-[#b84f4f]">{{ hostFormError }}</p>
      </div>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <label class="mb-3 block text-xs font-black text-brown">统一后端地址</label>
      <div class="flex gap-2">
        <div class="relative min-w-0 flex-1">
          <input
            v-model="backendUrl"
            :type="backendUrlVisible ? 'text' : 'password'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :placeholder="configState.accountApiUrl || 'https://api.example.com'"
            class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 pr-11 text-xs font-bold text-brown outline-none"
          />
          <VisibilityToggleButton
            :visible="backendUrlVisible"
            class="absolute right-2 top-1/2 -translate-y-1/2"
            @toggle="backendUrlVisible = !backendUrlVisible"
          />
        </div>
        <BearButton class="h-10 px-4 text-xs" @click="saveBackend">保存</BearButton>
      </div>
      <p v-if="backendMessage" class="mt-2 text-xs text-[#2f7d4b]">{{ backendMessage }}</p>
      <p v-if="backendError" class="mt-2 text-xs text-[#b84f4f]">{{ backendError }}</p>
    </div>

    <div class="rounded-3xl bg-white/70 p-4">
      <label class="mb-3 block text-xs font-black text-brown">配置导入</label>
      <div class="space-y-2">
        <input
          v-model="importUrl"
          type="url"
          placeholder="配置链接"
          class="h-10 w-full rounded-full border-2 border-[#c47d2c] bg-white px-4 text-xs font-bold text-brown outline-none"
        />
        <BearButton class="h-9 w-full text-xs" :disabled="importing" @click="importFromUrl">
          {{ importing ? '导入中…' : '从链接导入' }}
        </BearButton>
        <p v-if="importError" class="text-xs text-[#b84f4f]">{{ importError }}</p>
        <p v-if="importMessage" class="text-xs text-[#2f7d4b]">{{ importMessage }}</p>
        <p v-for="error in configState.errors" :key="error" class="text-xs text-[#b84f4f]">{{ error }}</p>
        <button v-if="configState.hasImportedConfig" class="text-xs font-black text-[#b84f4f] underline" @click="clearImport">
          清除本机导入配置
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import BearButton from '@/components/common/BearButton.vue'
import VisibilityToggleButton from '@/components/common/VisibilityToggleButton.vue'
import { useSourceStore } from '@/stores/sourceStore'
import { STORAGE_KEYS } from '@/config/constants'
import { readJson } from '@/services/storage'
import {
  clearImportedConfig,
  configState,
  fetchImportedConfig,
  getEffectiveBackendUrl,
  normalizeBackendOrigin,
  previewDeploymentBackendUrl,
  previewImportedBackendUrl,
  saveImportedConfig,
  saveLocalBackendUrl,
} from '@/config/configRuntime'
import { useAccountStore } from '@/stores/accountStore'
import { setFullscreenCoverEnabled } from '@/services/fullscreenCover'
import {
  isDanmakuPowerSaveEnabled,
  setDanmakuPowerSaveEnabled,
  getDanmakuSampleThreshold,
  setDanmakuSampleThreshold,
  DANMAKU_SAMPLE_THRESHOLD_MIN,
  DANMAKU_SAMPLE_THRESHOLD_MAX,
} from '@/services/danmakuPowerSave'

const sourceStore = useSourceStore()
const accountStore = useAccountStore()

const importUrl = ref('')
const importing = ref(false)
const importError = ref('')
const importMessage = ref('')
const backendUrl = ref(configState.localBackendUrl || configState.accountApiUrl || '')
const backendUrlVisible = ref(false)
const backendError = ref('')
const backendMessage = ref('')

const fullscreenCoverEnabled = ref(readJson(STORAGE_KEYS.fullscreenCoverEnabled, true) === true)
const danmakuPowerSaveEnabled = ref(isDanmakuPowerSaveEnabled())
const danmakuSampleThreshold = ref(getDanmakuSampleThreshold())
const danmakuSampleThresholdMin = DANMAKU_SAMPLE_THRESHOLD_MIN
const danmakuSampleThresholdMax = DANMAKU_SAMPLE_THRESHOLD_MAX

const form = reactive({ id: '', name: '', url: '', detail: '' })
const formError = ref('')
const editingIndex = ref(null)

const hostForm = reactive({ name: '', baseUrl: '', token: '' })
const hostFormError = ref('')
const danmakuBaseUrlVisible = ref(false)
const danmakuTokenVisible = ref(false)
const visibleDanmuHostIds = ref(new Set())

function isDanmuHostVisible(id) {
  return visibleDanmuHostIds.value.has(id)
}

function toggleDanmuHost(id) {
  const next = new Set(visibleDanmuHostIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  visibleDanmuHostIds.value = next
}

function syncFullscreenCoverSetting() {
  setFullscreenCoverEnabled(fullscreenCoverEnabled.value)
}

function syncDanmakuPowerSave() {
  setDanmakuPowerSaveEnabled(danmakuPowerSaveEnabled.value)
}

function syncDanmakuSampleThreshold() {
  setDanmakuSampleThreshold(danmakuSampleThreshold.value)
  danmakuSampleThreshold.value = getDanmakuSampleThreshold()
}

function backendChangeError(nextBackend) {
  if (accountStore.isAuthed && nextBackend !== getEffectiveBackendUrl()) {
    return '修改后端地址前请先退出当前账号，避免把会话切换到新服务'
  }
  return ''
}

function syncBackendField() {
  backendUrl.value = configState.localBackendUrl || configState.accountApiUrl || ''
}

function applyImported(imported, meta) {
  const blocked = backendChangeError(previewImportedBackendUrl(imported))
  if (blocked) throw new Error(blocked)
  saveImportedConfig(imported, meta)
  sourceStore.applyImportedConfig()
  syncBackendField()
  if (!accountStore.isAuthed) void accountStore.recheck()
  importMessage.value = '配置已导入并保存在当前浏览器'
  importError.value = ''
}

async function importFromUrl() {
  if (importing.value) return
  importing.value = true
  importError.value = ''
  importMessage.value = ''
  try {
    const imported = await fetchImportedConfig(importUrl.value)
    applyImported(imported, { sourceUrl: importUrl.value.trim() })
  } catch (error) {
    importError.value = error?.message || '配置导入失败'
  } finally {
    importing.value = false
  }
}

function clearImport() {
  const blocked = backendChangeError(previewDeploymentBackendUrl())
  if (blocked) {
    importError.value = blocked
    importMessage.value = ''
    return
  }
  clearImportedConfig()
  sourceStore.applyImportedConfig()
  syncBackendField()
  if (!accountStore.isAuthed) void accountStore.recheck()
  importMessage.value = '已清除本机导入配置'
  importError.value = ''
}

function saveBackend() {
  const normalized = normalizeBackendOrigin(backendUrl.value)
  if (backendUrl.value.trim() && !normalized) {
    backendError.value = '后端地址必须是完整的 http(s) origin'
    backendMessage.value = ''
    return
  }
  const blocked = backendChangeError(normalized || configState.accountApiUrl)
  if (blocked) {
    backendError.value = blocked
    backendMessage.value = ''
    return
  }
  const result = saveLocalBackendUrl(backendUrl.value)
  if (!result.ok) {
    backendError.value = result.error
    backendMessage.value = ''
    return
  }
  backendUrl.value = result.value || configState.accountApiUrl || ''
  backendError.value = ''
  backendMessage.value = result.value ? '本地后端地址已保存' : '已清除本地覆盖'
  if (!accountStore.isAuthed) void accountStore.recheck()
}

function selectAllBuiltin() {
  sourceStore.setSelectedApis(sourceStore.builtinApis.map(site => site.id))
}

function clearAllBuiltin() {
  sourceStore.setSelectedApis([])
}

function resetForm() {
  form.id = ''
  form.name = ''
  form.url = ''
  form.detail = ''
  editingIndex.value = null
  formError.value = ''
}

function startEdit(index) {
  const api = sourceStore.customApis[index]
  if (!api) return
  form.id = api.id
  form.name = api.name
  form.url = api.url
  form.detail = api.detail || ''
  editingIndex.value = index
}

function cancelEdit() {
  resetForm()
}

function submitForm() {
  const payload = {
    id: form.id,
    name: form.name,
    url: form.url,
    detail: form.detail,
    isAdult: false,
  }
  const error = editingIndex.value === null
    ? sourceStore.addCustomApi(payload)
    : sourceStore.updateCustomApi(editingIndex.value, payload)

  if (error) {
    formError.value = error
    return
  }
  resetForm()
}

function submitHostForm() {
  if (!hostForm.name.trim() || !hostForm.token.trim() || !/^https?:\/\/.+/i.test(hostForm.baseUrl.trim())) {
    hostFormError.value = '请完整填写名称、Base URL 与 Token'
    return
  }
  const ok = sourceStore.addDanmuHost({ ...hostForm })
  if (!ok) {
    hostFormError.value = '添加失败，请检查是否已存在同名 Host'
    return
  }
  hostForm.name = ''
  hostForm.baseUrl = ''
  hostForm.token = ''
  hostFormError.value = ''
}
</script>
