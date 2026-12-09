import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('本地删除 API 存在，且同步引擎随 /sync 上报单条删除', () => {
  const store = readFileSync(new URL('../src/stores/videoStore.js', import.meta.url), 'utf8')
  const engine = readFileSync(new URL('../src/services/syncEngine.js', import.meta.url), 'utf8')
  assert.match(store, /function removeHistoryItem\(sourceId, id\)/, '本地删除函数存在')
  assert.match(store, /emitChange\(\{ type: 'history-delete', key:/, '触发同步事件')
  assert.match(engine, /event\?\.type === 'history-delete'/, '同步引擎接收删除事件')
  assert.match(engine, /payload\.deletedHistory = deletedHistory/, '删除 key 随同步上报')
  assert.match(engine, /ack\.acceptedDeletes/, '根据后端确认清除删除标记')
})

test('历史条目显示资源来源并提供单条删除入口', () => {
  const drawer = readFileSync(new URL('../src/components/history/HistoryDrawer.vue', import.meta.url), 'utf8')
  const home = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
  assert.match(drawer, /item\.sourceName \|\| '未知资源'/, '默认展示播放资源')
  assert.match(drawer, /\$emit\('remove', item\)/, '每条记录有删除按钮')
  assert.match(drawer, /defineEmits\(\['open', 'clear', 'remove'\]\)/)
  assert.match(home, /@remove="removeHistoryItem"/)
  assert.match(home, /videoStore\.removeHistoryItem\(item\.sourceId, item\.id\)/)
})
