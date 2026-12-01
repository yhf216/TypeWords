import test from 'node:test'
import assert from 'node:assert/strict'
import { ONLINE_VOICES, getOnlineVoice, resolveOnlineVoice } from '../shared/online-voices.ts'
import { combineTtsVoices } from '../app/core/utils/tts-voices.ts'

test('online voices have stable distinct IDs and cover British and American male/female voices', () => {
  assert.equal(new Set(ONLINE_VOICES.map(v=>v.shortName)).size,ONLINE_VOICES.length)
  for (const lang of ['en-GB','en-US']) for (const gender of ['Female','Male']) assert.ok(ONLINE_VOICES.some(v=>v.lang===lang&&v.gender===gender))
  assert.equal(getOnlineVoice('edge:en-GB-SoniaNeural').name,'Sonia')
  for (const value of ['windows:Zira','en-GB-SoniaNeural','edge:../../file','edge:unknown']) assert.equal(getOnlineVoice(value),undefined)
})

test('online speech requires permission and does not override an explicit local voice', () => {
  assert.equal(resolveOnlineVoice('edge:en-GB-SoniaNeural',false),undefined)
  assert.equal(resolveOnlineVoice('',true,'en-GB').shortName,'en-GB-SoniaNeural')
  assert.equal(resolveOnlineVoice('',true,'en-US').shortName,'en-US-JennyNeural')
  assert.equal(resolveOnlineVoice('windows:Microsoft Zira Desktop',true),undefined)
  assert.equal(resolveOnlineVoice('An explicitly selected browser voice',true),undefined)
})

test('network choices remain visible but disabled until enabled; local choices remain usable', () => {
  const local = [{name:'Zira',lang:'en-US'}]
  const offline = combineTtsVoices([],local,ONLINE_VOICES,false)
  assert.equal(offline[0].value,'windows:Zira')
  assert.ok(offline.filter(v=>v.provider==='edge').every(v=>v.disabled))
  assert.ok(combineTtsVoices([],local,ONLINE_VOICES,true).filter(v=>v.provider==='edge').every(v=>!v.disabled))
})
