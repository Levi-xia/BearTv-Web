import test from 'node:test'
import assert from 'node:assert/strict'

import {
  findCustomSource,
  normalizeSourceApi,
  validateCustomSource,
  validateSourceId,
} from '../src/services/sourceIdentity.js'

test('source ids are explicit lowercase keys', () => {
  assert.equal(validateSourceId('my_source-2'), '')
  assert.match(validateSourceId(''), /必须填写/)
  assert.match(validateSourceId('Upper'), /只能使用/)
  assert.match(validateSourceId('bad:id'), /只能使用/)
})

test('API URLs normalize host casing and trailing slashes', () => {
  assert.equal(
    normalizeSourceApi('HTTPS://Example.com/api/'),
    'https://example.com/api',
  )
  assert.equal(normalizeSourceApi('ftp://example.com/api'), '')
})

test('custom source validation rejects id and URL conflicts', () => {
  const existing = [
    { id: 'source_a', name: 'A', url: 'https://a.example/api' },
  ]
  const options = {
    customSources: existing,
    builtinIds: ['jyzy'],
    builtinSources: [
      { id: 'jyzy', api: 'https://jy.example/api' },
    ],
  }

  assert.equal(validateCustomSource({
    id: 'source_b',
    name: 'B',
    url: 'https://b.example/api',
  }, options), '')
  assert.match(validateCustomSource({
    id: 'jyzy',
    name: 'B',
    url: 'https://b.example/api',
  }, options), /内置源冲突/)
  assert.match(validateCustomSource({
    id: 'source_a',
    name: 'B',
    url: 'https://b.example/api',
  }, options), /已存在/)
  assert.match(validateCustomSource({
    id: 'source_b',
    name: 'B',
    url: 'HTTPS://A.example/api/',
  }, options), /API 地址已存在/)
  assert.match(validateCustomSource({
    id: 'source_b',
    name: 'B',
    url: 'https://jy.example/api/',
  }, options), /内置源冲突/)
})

test('custom sources resolve by explicit id instead of array position', () => {
  const sources = [
    { id: 'source_a', name: 'A', url: 'https://a.example/api' },
    { id: 'source_b', name: 'B', url: 'https://b.example/api' },
  ]
  assert.equal(findCustomSource('source_b', sources)?.name, 'B')
  assert.equal(findCustomSource('missing', sources), null)
})
