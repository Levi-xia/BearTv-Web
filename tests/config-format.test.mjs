import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ConfigFormatError,
  decodeConfigPayload,
  parseConfigSecrets,
} from '../src/config/configFormat.js'

const cms = [
  {
    id: 'source_a',
    name: '资源 A',
    api: 'https://cms-a.example/api.php/provide/vod',
    detail: '',
    headers: { Referer: 'https://cms-a.example/' },
  },
]

test('App secrets 格式接受空的 Web 未使用字段并忽略 TMDB/IPTV', () => {
  const normalized = parseConfigSecrets({
    TMDB_API_KEY: 'ignored',
    TMDB_PROXY_BASE: 'https://tmdb.example',
    IPTV_PLAYLIST_URL: 'https://iptv.example/list.m3u',
    CMS_SITES_JSON: cms,
    DEFAULT_SELECTED_JSON: ['source_a'],
    DANMAKU_BASE_URL: '',
    DANMAKU_TOKEN: '',
    BEARTV_API_URL: 'https://api.example',
  })

  assert.deepEqual(normalized.cmsSites, [{
    id: 'source_a',
    name: '资源 A',
    api: 'https://cms-a.example/api.php/provide/vod',
    detail: '',
    headers: { Referer: 'https://cms-a.example/' },
    adult: false,
  }])
  assert.deepEqual(normalized.selectedSourceIds, ['source_a'])
  assert.equal(normalized.danmakuHosts, undefined)
  assert.equal(normalized.accountApiUrl, 'https://api.example')
  assert.ok(!('tmdb' in normalized))
  assert.ok(!('iptv' in normalized))
})

test('App 分享链接的单元素 base64 数组与直接 secrets JSON 均可导入', () => {
  const secrets = JSON.stringify({
    CMS_SITES_JSON: JSON.stringify(cms),
    DEFAULT_SELECTED_JSON: JSON.stringify(['source_a']),
    DANMAKU_BASE_URL: 'https://danmu.example',
    DANMAKU_TOKEN: 'test-token',
    DANMAKU_NAME: '弹幕源',
    BEARTV_API_URL: 'https://api.example',
  })
  const linked = decodeConfigPayload(JSON.stringify([Buffer.from(secrets).toString('base64')]))
  const direct = decodeConfigPayload(secrets)

  assert.deepEqual(linked, direct)
  assert.equal(linked.danmakuHosts[0].id, 'danmaku_default')
  assert.equal(linked.danmakuHosts[0].token, 'test-token')
})

test('CMS 与默认选中配置会拒绝重复、无效和悬空引用', () => {
  assert.throws(
    () => parseConfigSecrets({
      CMS_SITES_JSON: [cms[0], { ...cms[0], api: 'https://other.example/api' }],
    }),
    error => error instanceof ConfigFormatError && /ID.*重复/.test(error.message),
  )
  assert.throws(
    () => parseConfigSecrets({
      CMS_SITES_JSON: [cms[0], { ...cms[0], id: 'source_b' }],
    }),
    error => error instanceof ConfigFormatError && /API 地址重复/.test(error.message),
  )
  assert.throws(
    () => parseConfigSecrets({
      CMS_SITES_JSON: cms,
      DEFAULT_SELECTED_JSON: ['missing'],
    }),
    error => error instanceof ConfigFormatError && /不存在/.test(error.message),
  )
})

test('弹幕与后端地址执行成对和 origin 校验', () => {
  assert.throws(
    () => parseConfigSecrets({ DANMAKU_BASE_URL: 'https://danmu.example' }),
    /同时填写/,
  )
  assert.throws(
    () => parseConfigSecrets({ BEARTV_API_URL: 'https://api.example/path' }),
    /origin/,
  )
  assert.throws(
    () => parseConfigSecrets({ BEARTV_API_URL: 'https://user:secret@api.example' }),
    /origin/,
  )
})

test('空、损坏或非 App 格式的链接内容会被拒绝', () => {
  assert.throws(() => decodeConfigPayload(''), /为空/)
  assert.throws(() => decodeConfigPayload('{'), /有效 JSON/)
  assert.throws(() => decodeConfigPayload(JSON.stringify([])), /App 格式/)
  assert.throws(() => decodeConfigPayload(JSON.stringify(['not-base64'])), /有效 JSON/)
  assert.throws(() => parseConfigSecrets({
    CMS_SITES_JSON: '',
    DANMAKU_BASE_URL: '',
    DANMAKU_TOKEN: '',
    BEARTV_API_URL: '',
  }), /没有 Web 可用/)
})
