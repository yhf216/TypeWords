import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeWordDetails } from '../app/core/utils/word-details.ts'
import { normalizeDictionaryKey, dictionaryBucket } from '../shared/local-dictionary.ts'

const base = { id: 'my-progress-id', word: 'cancel', phonetic0: '', phonetic1: '', trans: [{ pos: '', cn: '取消' }], sentences: [], phrases: [], synos: [], etymology: [], relWords: { root: '', rels: [] } }
const detail = { ...base, id: 'source-id', phonetic0: 'kænsəl', trans: [{ pos: 'v', cn: '取消' }], sentences: [{ c: 'Our flight was cancelled.', cn: '我们的航班取消了。' }] }

test('dictionary enrichment keeps the study ID and leaves the typing word untouched', () => {
  const result = mergeWordDetails(base, detail)
  assert.equal(result.id, base.id)
  assert.equal(result.sentences.length, 1)
  assert.equal(base.sentences.length, 0)
  assert.equal(result.trans[0].pos, 'v')
})

test('custom translations are preserved when more examples become available', () => {
  const custom = { ...base, custom: true, trans: [{ pos: '', cn: '我的自定义解释' }] }
  assert.deepEqual(mergeWordDetails(custom, detail).trans, custom.trans)
})

test('stale details for another word are ignored', () => {
  assert.equal(mergeWordDetails(base, { ...detail, word: 'prepare' }), base)
})

test('dictionary keys handle capitals and curly apostrophes consistently', () => {
  assert.equal(normalizeDictionaryKey(' DON’T '), "don't")
  assert.equal(dictionaryBucket(normalizeDictionaryKey('Cancel')), dictionaryBucket('cancel'))
  assert.match(dictionaryBucket('cancel'), /^[0-9a-f]{2}$/)
})
