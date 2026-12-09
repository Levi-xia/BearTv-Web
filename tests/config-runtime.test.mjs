import test from 'node:test'
import assert from 'node:assert/strict'

import {
  clearImportedConfig,
  configState,
  getEffectiveBackendUrl,
  reloadConfig,
  saveImportedConfig,
  saveLocalBackendUrl,
} from '../src/config/configRuntime.js'

function source(id, api) {
  return {
    id,
    name: id,
    api,
    detail: '',
    headers: {},
    adult: false,
  }
}

test('配置优先级与清空回退：本地后端 > 本机导入 > 部署默认', () => {
  const originalWindow = globalThis.window
  const originalStorage = globalThis.localStorage
  const values = new Map()
  globalThis.window = {
    __ENV__: {
      CMS_SITES_JSON: JSON.stringify([{ id: 'deploy_a', name: '部署源', api: 'https://deploy.example/api' }]),
      DEFAULT_SELECTED_JSON: '["deploy_a"]',
      BEARTV_API_URL: 'https://deploy-api.example',
    },
  }
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  }

  try {
    reloadConfig()
    assert.deepEqual(configState.cmsSites.map(item => item.id), ['deploy_a'])
    assert.equal(getEffectiveBackendUrl(), 'https://deploy-api.example')

    const imported = {
      cmsSites: [source('imported_a', 'https://imported.example/api')],
      selectedSourceIds: ['imported_a'],
      danmakuHosts: [],
      accountApiUrl: 'https://imported-api.example',
    }
    saveImportedConfig(imported, { sourceUrl: 'https://config.example/app.json' })
    assert.deepEqual(configState.cmsSites.map(item => item.id), ['imported_a'])
    assert.deepEqual(configState.selectedSourceIds, ['imported_a'])
    assert.equal(getEffectiveBackendUrl(), 'https://imported-api.example')
    assert.equal(configState.hasImportedConfig, true)

    assert.equal(saveLocalBackendUrl('https://local-api.example').ok, true)
    assert.equal(getEffectiveBackendUrl(), 'https://local-api.example')

    assert.equal(saveLocalBackendUrl('').ok, true)
    assert.equal(getEffectiveBackendUrl(), 'https://imported-api.example')

    clearImportedConfig()
    assert.deepEqual(configState.cmsSites.map(item => item.id), ['deploy_a'])
    assert.equal(getEffectiveBackendUrl(), 'https://deploy-api.example')
    assert.equal(configState.hasImportedConfig, false)
  } finally {
    globalThis.window = originalWindow
    globalThis.localStorage = originalStorage
  }
})

test('非法本地后端地址不会写入存储或覆盖部署值', () => {
  const originalWindow = globalThis.window
  const originalStorage = globalThis.localStorage
  const values = new Map()
  globalThis.window = { __ENV__: { BEARTV_API_URL: 'https://deploy-api.example' } }
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  }

  try {
    reloadConfig()
    const result = saveLocalBackendUrl('https://local.example/path')
    assert.equal(result.ok, false)
    assert.equal(getEffectiveBackendUrl(), 'https://deploy-api.example')
    assert.equal(values.has('beartv.localBackendUrl'), false)
  } finally {
    globalThis.window = originalWindow
    globalThis.localStorage = originalStorage
  }
})
