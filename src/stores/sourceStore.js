import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { CUSTOM_API_CONFIG, STORAGE_KEYS } from '@/config/constants'
import { getDefaultDanmuHostDefinition, normalizeDanmuHost } from '@/config/danmakuHosts'
import {
  configState,
  getConfiguredDanmakuHosts,
  getConfiguredSources,
  getDefaultSelectedSourceIds,
} from '@/config/configRuntime'
import { readJson, writeJson } from '@/services/storage'
import {
  normalizeSourceId,
  sameSourceId,
  validateCustomSource,
  validateSourceId,
} from '@/services/sourceIdentity'

function loadCustomApis() {
  const raw = readJson(STORAGE_KEYS.customApis, [])
  if (!Array.isArray(raw)) return []
  const seen = new Set(getConfiguredSources().map(site => site.id))
  return raw.filter(Boolean).map((site, index) => {
    let id = String(site.id || `custom_${index}`)
    if (validateSourceId(id) || seen.has(id)) {
      let n = index
      do {
        id = `custom_${n}`
        n += 1
      } while (seen.has(id))
    }
    seen.add(id)
    return { ...site, id }
  })
}

function loadSelectedApis() {
  const stored = readJson(STORAGE_KEYS.selectedApis, null)
  if (Array.isArray(stored)) return stored
  return getDefaultSelectedSourceIds()
}

function loadDanmuHosts() {
  const stored = readJson(STORAGE_KEYS.danmuHosts, [])
  const normalized = Array.isArray(stored)
    ? stored.map((host, index) => normalizeDanmuHost(host, `imported_${index}`)).filter(Boolean)
    : []
  if (normalized.length > 0) return normalized
  return getConfiguredDanmakuHosts()
    .map(host => normalizeDanmuHost(host))
    .filter(Boolean)
}

function readCustomizationFlag(flagKey, storedValue) {
  const explicit = readJson(flagKey, null)
  if (explicit === true || explicit === false) return explicit
  // Older versions persisted choices without a flag. Preserve them as local
  // overrides the first time the layered configuration is loaded.
  return storedValue !== null
}

export const useSourceStore = defineStore('sources', () => {
  const storedSelection = readJson(STORAGE_KEYS.selectedApis, null)
  const storedDanmuHosts = readJson(STORAGE_KEYS.danmuHosts, null)
  const selectionCustomized = ref(readCustomizationFlag(
    STORAGE_KEYS.sourceSelectionCustomized,
    storedSelection,
  ))
  const danmuHostsCustomized = ref(readCustomizationFlag(
    STORAGE_KEYS.danmuHostsCustomized,
    storedDanmuHosts,
  ))
  writeJson(STORAGE_KEYS.sourceSelectionCustomized, selectionCustomized.value)
  writeJson(STORAGE_KEYS.danmuHostsCustomized, danmuHostsCustomized.value)
  const selectedApis = ref(loadSelectedApis())
  const customApis = ref(loadCustomApis())
  const selectedDanmuHostId = ref(readJson(
    STORAGE_KEYS.selectedDanmuHostId,
    getDefaultDanmuHostDefinition()?.id || '',
  ))
  const danmuHosts = ref(loadDanmuHosts())

  const builtinApis = computed(() => configState.cmsSites.map(site => ({ ...site, builtin: true })))

  const allSourceOptions = computed(() => [
    ...builtinApis.value.map(site => ({
      id: site.id,
      name: site.name,
      api: site.api,
      detail: site.detail || '',
      builtin: true,
      adult: Boolean(site.adult),
    })),
    ...customApis.value.map(site => ({
      id: site.id,
      name: site.name,
      api: site.url,
      detail: site.detail || '',
      builtin: false,
      adult: Boolean(site.isAdult),
    })),
  ])

  const selectedSourceRefs = computed(() => {
    const set = new Set(selectedApis.value)
    return allSourceOptions.value.filter(site => set.has(site.id)).map(site => ({ id: site.id, name: site.name }))
  })

  const selectedDanmuHost = computed(() => {
    return danmuHosts.value.find(host => host.id === selectedDanmuHostId.value) || danmuHosts.value[0]
  })

  function persistSelectedApis(manual = false) {
    writeJson(STORAGE_KEYS.selectedApis, selectedApis.value)
    if (manual) {
      selectionCustomized.value = true
      writeJson(STORAGE_KEYS.sourceSelectionCustomized, true)
    }
  }

  function persistCustomApis() {
    writeJson(STORAGE_KEYS.customApis, customApis.value)
  }

  function persistDanmuHosts(manual = false) {
    writeJson(STORAGE_KEYS.danmuHosts, danmuHosts.value)
    if (manual) {
      danmuHostsCustomized.value = true
      writeJson(STORAGE_KEYS.danmuHostsCustomized, true)
    }
  }

  function setSelectedApis(ids) {
    selectedApis.value = Array.from(new Set(ids)).filter(Boolean)
    persistSelectedApis(true)
  }

  function toggleApi(id) {
    const next = new Set(selectedApis.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    selectedApis.value = Array.from(next)
    persistSelectedApis(true)
  }

  function customApiValidationError(api, ignoreIndex = null) {
    return validateCustomSource(api, {
      customSources: customApis.value,
      builtinIds: builtinApis.value.map(site => site.id),
      builtinSources: builtinApis.value,
      ignoreIndex,
    })
  }

  /** Returns an error message, or an empty string after adding. */
  function addCustomApi(api) {
    if (customApis.value.length >= CUSTOM_API_CONFIG.maxSources) {
      return `最多添加 ${CUSTOM_API_CONFIG.maxSources} 个自定义源`
    }
    const error = customApiValidationError(api)
    if (error) return error
    customApis.value.push({
      id: normalizeSourceId(api.id),
      name: api.name.trim(),
      url: api.url.trim().replace(/\/+$/, ''),
      detail: (api.detail || '').trim().replace(/\/+$/, ''),
      isAdult: Boolean(api.isAdult),
    })
    persistCustomApis()
    return ''
  }

  /** Returns an error message, or an empty string after saving. */
  function updateCustomApi(index, nextApi) {
    if (!customApis.value[index] || !nextApi) return '自定义源不存在'
    const error = customApiValidationError(nextApi, index)
    if (error) return error
    const oldId = customApis.value[index].id
    const newId = normalizeSourceId(nextApi.id)
    customApis.value[index] = {
      ...customApis.value[index],
      ...nextApi,
      id: newId,
      name: String(nextApi.name || '').trim(),
      url: String(nextApi.url || '').trim().replace(/\/+$/, ''),
      detail: String(nextApi.detail || '').trim().replace(/\/+$/, ''),
    }
    if (!sameSourceId(oldId, newId) && selectedApis.value.includes(oldId)) {
      selectedApis.value = selectedApis.value.map(id => id === oldId ? newId : id)
      persistSelectedApis(true)
    }
    persistCustomApis()
    return ''
  }

  function removeCustomApi(index) {
    if (index < 0 || index >= customApis.value.length) return false
    const removedId = customApis.value[index].id
    customApis.value.splice(index, 1)
    if (selectedApis.value.includes(removedId)) {
      selectedApis.value = selectedApis.value.filter(id => id !== removedId)
      persistSelectedApis(true)
    }
    persistCustomApis()
    return true
  }

  function resetCustomApis() {
    customApis.value = []
    persistCustomApis()
  }

  function setDanmuHosts(nextHosts) {
    const fallback = getConfiguredDanmakuHosts()
    danmuHosts.value = Array.isArray(nextHosts) && nextHosts.length > 0
      ? nextHosts
      : fallback
    persistDanmuHosts(true)
  }

  function addDanmuHost(host) {
    const normalized = normalizeDanmuHost(host)
    if (!normalized) return false
    if (danmuHosts.value.some(item => item.id === normalized.id)) return false
    danmuHosts.value.push(normalized)
    persistDanmuHosts(true)
    return true
  }

  function updateDanmuHost(index, host) {
    const normalized = normalizeDanmuHost(host, danmuHosts.value[index]?.id)
    if (!normalized || !danmuHosts.value[index]) return false
    danmuHosts.value[index] = normalized
    if (selectedDanmuHostId.value === host.id) {
      selectedDanmuHostId.value = normalized.id
      writeJson(STORAGE_KEYS.selectedDanmuHostId, selectedDanmuHostId.value)
    }
    persistDanmuHosts(true)
    return true
  }

  function removeDanmuHost(index) {
    const host = danmuHosts.value[index]
    if (!host || host.builtin) return false
    danmuHosts.value.splice(index, 1)
    if (selectedDanmuHostId.value === host.id) {
      selectedDanmuHostId.value = danmuHosts.value[0]?.id || getDefaultDanmuHostDefinition()?.id || ''
      writeJson(STORAGE_KEYS.selectedDanmuHostId, selectedDanmuHostId.value)
    }
    persistDanmuHosts(true)
    return true
  }

  function selectDanmuHost(id) {
    if (!id) return
    selectedDanmuHostId.value = id
    writeJson(STORAGE_KEYS.selectedDanmuHostId, id)
  }

  if (!Array.isArray(storedSelection)) {
    selectedApis.value = getDefaultSelectedSourceIds()
    persistSelectedApis(false)
  }

  if (!selectedDanmuHostId.value && getDefaultDanmuHostDefinition()?.id) {
    selectedDanmuHostId.value = getDefaultDanmuHostDefinition().id
    writeJson(STORAGE_KEYS.selectedDanmuHostId, selectedDanmuHostId.value)
  }

  function reloadFromConfig() {
    if (!selectionCustomized.value) {
      selectedApis.value = getDefaultSelectedSourceIds()
      persistSelectedApis(false)
    }
    if (!danmuHostsCustomized.value) {
      danmuHosts.value = getConfiguredDanmakuHosts()
        .map(host => normalizeDanmuHost(host))
        .filter(Boolean)
      const selectedExists = danmuHosts.value.some(host => host.id === selectedDanmuHostId.value)
      if (!selectedExists) selectedDanmuHostId.value = danmuHosts.value[0]?.id || ''
      writeJson(STORAGE_KEYS.selectedDanmuHostId, selectedDanmuHostId.value)
    }
  }

  function applyImportedConfig() {
    reloadFromConfig()
  }

  return {
    selectedApis,
    customApis,
    selectedDanmuHostId,
    danmuHosts,
    builtinApis,
    allSourceOptions,
    selectedSourceRefs,
    selectedDanmuHost,
    setSelectedApis,
    toggleApi,
    addCustomApi,
    updateCustomApi,
    removeCustomApi,
    resetCustomApis,
    setDanmuHosts,
    addDanmuHost,
    updateDanmuHost,
    removeDanmuHost,
    selectDanmuHost,
    applyImportedConfig,
    reloadFromConfig,
  }
})
