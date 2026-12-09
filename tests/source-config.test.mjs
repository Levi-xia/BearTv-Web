import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('导入配置立即刷新默认资源与弹幕，手动选择不会被后续配置覆盖', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'beartv-source-config-'))
  const originalWindow = globalThis.window
  const originalStorage = globalThis.localStorage
  const values = new Map()
  globalThis.window = {
    __ENV__: {
      CMS_SITES_JSON: '[{"id":"deploy_a","name":"部署源","api":"https://deploy.example/api"}]',
      DEFAULT_SELECTED_JSON: '["deploy_a"]',
    },
  }
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  }

  const bundle = await build({
    stdin: {
      contents: `
        export { createPinia, setActivePinia } from 'pinia';
        export { useSourceStore } from '@/stores/sourceStore';
        export { saveImportedConfig } from '@/config/configRuntime';
      `,
      resolveDir: process.cwd(),
      sourcefile: 'source-config-fixture.js',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    define: {
      'import.meta.env': '{}',
      'process.env.NODE_ENV': '"production"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    plugins: [{
      name: 'source-alias',
      setup(builder) {
        builder.onResolve({ filter: /^@\// }, args => ({
          path: resolve('src', `${args.path.slice(2)}.js`),
        }))
      },
    }],
  })
  const file = join(directory, 'fixture.mjs')
  await writeFile(file, bundle.outputFiles[0].text)

  try {
    const module = await import(pathToFileURL(file))
    module.setActivePinia(module.createPinia())
    const sourceStore = module.useSourceStore()
    assert.deepEqual(sourceStore.selectedApis, ['deploy_a'])

    module.saveImportedConfig({
      cmsSites: [{
        id: 'imported_a',
        name: '导入源',
        api: 'https://imported.example/api',
        detail: '',
        headers: {},
        adult: false,
      }],
      selectedSourceIds: ['imported_a'],
      danmakuHosts: [{
        id: 'imported_danmaku',
        name: '导入弹幕',
        baseUrl: 'https://danmaku.example',
        token: 'test-token',
        builtin: true,
      }],
    })
    sourceStore.applyImportedConfig()
    assert.deepEqual(sourceStore.selectedApis, ['imported_a'])
    assert.deepEqual(sourceStore.danmuHosts.map(host => host.id), ['imported_danmaku'])

    sourceStore.toggleApi('imported_a')
    sourceStore.setDanmuHosts([{
      id: 'local_danmaku',
      name: '本机弹幕',
      baseUrl: 'https://local-danmaku.example',
      token: 'local-token',
    }])
    module.saveImportedConfig({
      cmsSites: [{
        id: 'later_a',
        name: '后续源',
        api: 'https://later.example/api',
        detail: '',
        headers: {},
        adult: false,
      }],
      selectedSourceIds: ['later_a'],
      danmakuHosts: [{
        id: 'later_danmaku',
        name: '后续弹幕',
        baseUrl: 'https://later-danmaku.example',
        token: 'later-token',
        builtin: true,
      }],
    })
    sourceStore.applyImportedConfig()
    assert.deepEqual(sourceStore.selectedApis, [])
    assert.deepEqual(sourceStore.danmuHosts.map(host => host.id), ['local_danmaku'])
  } finally {
    globalThis.window = originalWindow
    globalThis.localStorage = originalStorage
    await rm(directory, { recursive: true, force: true })
  }
})
