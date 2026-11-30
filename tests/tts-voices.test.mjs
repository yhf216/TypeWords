import test from 'node:test'
import assert from 'node:assert/strict'
import { combineTtsVoices, getWindowsVoiceName } from '../app/core/utils/tts-voices.ts'

test('Windows voices remain selectable when WebView2 exposes no browser voices', () => {
  const voices = combineTtsVoices([], [{name:'Microsoft Zira Desktop',lang:'en-US'}])
  assert.equal(voices.length,1)
  assert.equal(voices[0].value,'windows:Microsoft Zira Desktop')
  assert.equal(getWindowsVoiceName(voices[0].value),'Microsoft Zira Desktop')
})

test('browser and Windows voices keep distinct IDs and only English voices are offered', () => {
  const voices = combineTtsVoices([{name:'Zira',lang:'EN-us',localService:true},{name:'Chinese',lang:'zh-CN',localService:true}], [{name:'Zira',lang:'en-US'}])
  assert.deepEqual(voices.map(v=>v.value),['windows:Zira','Zira'])
  assert.equal(getWindowsVoiceName('Zira'),'')
})
