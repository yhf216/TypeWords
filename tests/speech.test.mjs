import test from 'node:test'
import assert from 'node:assert/strict'
import { getSpeechVoices, rankSpeechVoices, speakWithBrowser, cancelBrowserSpeech } from '../app/core/utils/speech.ts'

const local = { name: 'Zira', lang: 'en-US', localService: true }
const online = { name: 'Natural Online', lang: 'en-US', localService: false }

class Synth extends EventTarget {
  voices = []
  attempts = []
  getVoices() { return this.voices }
  cancel() {}
  resume() {}
  speak(message) {
    this.attempts.push(message.voice?.name)
    queueMicrotask(() => {
      if (message.voice === online) message.onerror?.({ error: 'synthesis-failed' })
      else { message.onstart?.(); message.onend?.() }
    })
  }
}

test('voice enumeration times out and preserves existing listeners', async () => {
  const synth = new Synth()
  const existing = () => {}
  synth.onvoiceschanged = existing
  assert.deepEqual(await getSpeechVoices(synth, 10), [])
  assert.equal(synth.onvoiceschanged, existing)
})

test('concurrent voice listeners both receive a late voice list', async () => {
  const synth = new Synth()
  const first = getSpeechVoices(synth, 100)
  const second = getSpeechVoices(synth, 100)
  synth.voices = [local]
  synth.dispatchEvent(new Event('voiceschanged'))
  assert.deepEqual(await first, [local])
  assert.deepEqual(await second, [local])
})

test('automatic voice selection prefers a local English voice', () => {
  assert.equal(rankSpeechVoices([online, { name: 'Chinese', lang: 'zh-CN', localService: true }, local])[0], local)
})

test('offline speech never chooses an online browser voice or the unspecified default voice', async () => {
  assert.deepEqual(rankSpeechVoices([online,local],online.name,'en-US',false),[local])
  const synth = new Synth()
  synth.voices = [online]
  globalThis.speechSynthesis = synth
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
  assert.equal(await speakWithBrowser('Offline.',{isCurrent:()=>true,rate:1,volume:1,lang:'en-US',allowNetwork:false}),false)
  assert.deepEqual(synth.attempts,[])
})

test('an unavailable preferred online voice retries local speech', async () => {
  const synth = new Synth()
  synth.voices = [online, local]
  globalThis.speechSynthesis = synth
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
  let starts = 0
  assert.equal(await speakWithBrowser('A working example.', { isCurrent: () => true, rate: 1, volume: 1, lang: 'en-US', voiceName: online.name, onPlay: () => starts++ }), true)
  assert.deepEqual(synth.attempts, [online.name, local.name])
  assert.equal(starts, 1)
  cancelBrowserSpeech()
})

test('cancelled playback cannot start an obsolete word or its retry', async () => {
  const synth = new Synth()
  synth.voices = [local]
  globalThis.speechSynthesis = synth
  const pending = speakWithBrowser('Obsolete word.', { isCurrent: () => false, rate: 1, volume: 1, lang: 'en-US' })
  assert.equal(await pending, false)
  assert.deepEqual(synth.attempts, [])
})

test('speech errors report failure instead of pretending the sentence finished', async () => {
  const synth = new Synth()
  synth.voices = [online]
  globalThis.speechSynthesis = synth
  assert.equal(await speakWithBrowser('Example.', { isCurrent: () => true, rate: 1, volume: 1, lang: 'en-US' }), false)
})
