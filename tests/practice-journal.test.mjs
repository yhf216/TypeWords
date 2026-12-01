import test from 'node:test'
import assert from 'node:assert/strict'
import { readPracticeJournal, stagePracticeJournal, acknowledgePracticeJournal, createSerialWriteQueue, PRACTICE_WORD_JOURNAL_KEY } from '../app/core/utils/practice-journal.ts'
import { matchesTypingCheckpoint } from '../app/core/composables/practice-words/typing-checkpoint.ts'

function storage() {
  const map = new Map()
  return { getItem: key => map.get(key) ?? null, setItem: (key,value) => map.set(key,value), removeItem: key => map.delete(key) }
}

test('a checkpoint is immediately durable and detached from live practice state', () => {
  const local = storage()
  const state = { index: 3, cursor: { stepIndex: 1 } }
  stagePracticeJournal(state, 2, local)
  state.index = 0
  assert.equal(readPracticeJournal(local).val.index, 3)
})

test('finishing an older IndexedDB write cannot erase a newer checkpoint', () => {
  const local = storage()
  const first = stagePracticeJournal({index:1}, 2, local)
  const latest = stagePracticeJournal({index:2}, 2, local)
  acknowledgePracticeJournal(first.serialized, local)
  assert.equal(readPracticeJournal(local).val.index, 2)
  assert.ok(Date.parse(latest.payload.updated_at) > Date.parse(first.payload.updated_at))
  acknowledgePracticeJournal(latest.serialized, local)
  assert.equal(readPracticeJournal(local), null)
})

test('clearing a session records a durable tombstone instead of resurrecting old progress', () => {
  const local = storage()
  stagePracticeJournal({index:5}, 2, local)
  stagePracticeJournal(null, 2, local)
  assert.equal(readPracticeJournal(local).val, null)
  local.setItem(PRACTICE_WORD_JOURNAL_KEY, '{invalid')
  assert.equal(readPracticeJournal(local), null)
})

test('overlapping writes finish in order and a failed write does not block later saves', async () => {
  const enqueue = createSerialWriteQueue()
  const writes = []
  let finish
  const blocked = new Promise(resolve => { finish = resolve })
  const first = enqueue(async () => { await blocked; writes.push(1) })
  const failed = enqueue(async () => { throw new Error('disk busy') })
  const last = enqueue(async () => { writes.push(3) })
  const rejected = assert.rejects(failed, /disk busy/)
  finish()
  await Promise.all([first, rejected, last])
  assert.deepEqual(writes, [1,3])
})

test('typing state applies only to the same word and phase, including loop substeps', () => {
  const checkpoint = {word:'cancel',phaseKey:'system:0:1:main:0',input:'cancel',repeatCount:1,wholeInputAttempt:true,showWordResult:false}
  assert.equal(matchesTypingCheckpoint(checkpoint,'cancel',checkpoint.phaseKey),true)
  assert.equal(matchesTypingCheckpoint(checkpoint,'cancel','system:0:1:main:1'),false)
  assert.equal(matchesTypingCheckpoint(checkpoint,'different',checkpoint.phaseKey),false)
  assert.equal(matchesTypingCheckpoint({...checkpoint,repeatCount:-1},'cancel',checkpoint.phaseKey),false)
  assert.equal(matchesTypingCheckpoint({...checkpoint,judged:false},'cancel',checkpoint.phaseKey),true)
  assert.equal(matchesTypingCheckpoint({...checkpoint,judged:true},'cancel',checkpoint.phaseKey),true)
  assert.equal(matchesTypingCheckpoint({...checkpoint,judged:'true'},'cancel',checkpoint.phaseKey),false)
})
