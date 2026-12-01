// Requires a disposable .local/desktop-test-profile WebView2 host on CDP 9228.
// node scripts/smoke-desktop-regressions.mjs --test-profile [--desktop=.local/desktop-candidate]
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'

if (!process.argv.includes('--test-profile')) throw new Error('This test clears the disposable test profile. Pass --test-profile explicitly.')
const root = process.cwd()
const profile = resolve('.local/desktop-test-profile')
const desktop = resolve((process.argv.find(arg => arg.startsWith('--desktop=')) || '--desktop=.local/desktop-candidate').slice(10), 'TypeWords.Desktop.exe')
if (!desktop.startsWith(resolve('.local') + sep)) throw new Error('The test executable must stay inside .local.')
const ps = text => "'" + text.replaceAll("'", "''") + "'"
const run = promisify(execFile)
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const errors = []
let socket, pending, nextId
async function connect() {
  let target
  for (let n = 0; n < 100; n++) {
    try { target = (await (await fetch('http://127.0.0.1:9228/json/list')).json()).find(p => p.type === 'page') } catch {}
    if (target) break
    await delay(100)
  }
  assert.ok(target, 'The isolated desktop must be running with --debug-port 9228')
  pending = new Map(); nextId = 0
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject) => { socket.onopen = resolve; socket.onerror = reject })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const action = pending.get(message.id); pending.delete(message.id)
      message.error ? action.reject(new Error(JSON.stringify(message.error))) : action.resolve(message.result)
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails)
    if (message.method === 'Runtime.consoleAPICalled' && message.params.args.some(arg => String(arg.value).includes('Vue错误:'))) errors.push(message.params.args)
  }
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable')
}
function send(method,params={}) {
  return new Promise((resolve,reject) => { const id=++nextId; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params})) })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true})
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
async function wait(expression) {
  for (let n=0;n<150;n++) { if (await evaluate(expression)) return; await delay(100) }
  throw new Error(`Timed out: ${expression}; ${await evaluate('document.body.innerText.slice(0,1000)')}`)
}
async function type(text) {
  for (const key of text) {
    const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key'+key.toUpperCase() : ''
    const windowsVirtualKeyCode = key === ' ' ? 32 : key.toUpperCase().charCodeAt(0)
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,text:key,windowsVirtualKeyCode,modifiers:0})
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode,modifiers:0})
  }
}
const inputText = "[...document.querySelectorAll('.typing-core .l')].map(e=>e.textContent).join('')"
const currentWord = "document.querySelector('.typing-core').textContent.trim()"
async function cache() {
  return await evaluate(`new Promise((resolve,reject)=>{const req=indexedDB.open('keyval-store');req.onerror=reject;req.onsuccess=()=>{const db=req.result;const get=db.transaction('keyval').objectStore('keyval').get('PracticeSaveWord');get.onsuccess=()=>{db.close();resolve(typeof get.result==='string'?JSON.parse(get.result):get.result)}}})`)
}
async function resumeFromHome() {
  await wait("location.pathname==='/words' && document.querySelector('.orange-btn .base-button') && document.body.innerText.includes('继续')")
  await evaluate("document.querySelector('.orange-btn .base-button').click()")
  await wait("location.pathname.includes('/practice-words/') && document.querySelector('.typing-core')")
}
async function restartNative() {
  const closePid = Number((await readFile(resolve(profile,'desktop.pid'),'utf8')).trim())
  await run('powershell.exe',['-NoProfile','-Command',`$p=Get-Process -Id ${closePid}; if($p.Path -ne ${ps(desktop)}){exit 1};$null=$p.CloseMainWindow();if(-not $p.WaitForExit(5000)){exit 2}`],{windowsHide:true})
  socket.close()
  // This is the interactive app under test: keep keyboard/focus behavior real.
  spawn(desktop,['--profile',profile,'--no-migrate','--debug-port','9228'],{detached:true,windowsHide:false,stdio:'ignore'}).unref()
  await connect()
}

await connect()
try {
  // Validate the native process/profile before clearing this test origin.
  const oldPid = Number((await readFile(resolve(profile,'desktop.pid'),'utf8')).trim())
  const identity = await run('powershell.exe',['-NoProfile','-Command',`$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${oldPid}'; if($p.ExecutablePath -ne ${ps(desktop)} -or -not $p.CommandLine.Contains(${ps(profile)})){exit 1}`],{windowsHide:true})
  assert.equal(identity.stderr,'')
  await send('Page.navigate',{url:'about:blank'})
  await wait("location.href==='about:blank'")
  await send('Storage.clearDataForOrigin',{origin:'http://localhost:5567',storageTypes:'all'})
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.setItem('tour-guide','1')}catch{}"})
  await send('Page.navigate',{url:'http://localhost:5567/words'})
  await wait("document.querySelector('#dict-local-ielts')")
  await evaluate("document.querySelector('#dict-local-ielts').click()")
  await wait("document.querySelector('#study') && !document.querySelector('#study').classList.contains('disabled')")
  await evaluate("document.querySelector('#study').click()")
  await wait("[...document.querySelectorAll('.base-button')].some(b=>b.innerText.trim()==='确认')")
  await evaluate("[...document.querySelectorAll('.base-button')].find(b=>b.innerText.trim()==='确认').click()")
  await wait("document.querySelector('.typing-core')")
  await evaluate("Object.assign(document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$pinia._s.get('setting'),{autoNextWord:false,repeatCount:1,spaceCooldownTime:0,wordSound:false,autoPlayFirstSentence:false,keyboardSound:false,effectSound:false,practiceSentence:false,first:false})")
  await delay(1300)
  const firstWord = await evaluate(currentWord)
  await type(firstWord)
  await wait(`${inputText}===${JSON.stringify(firstWord)}`)
  const pendingCheckpoint = await evaluate("JSON.parse(localStorage.getItem('PracticeSaveWord:pending'))")
  assert.equal(pendingCheckpoint.val.practiceData.typingCheckpoint.input,firstWord)
  // Reload before the 500 ms IndexedDB debounce.
  await send('Page.reload',{ignoreCache:true})
  await wait(`${inputText}===${JSON.stringify(firstWord)}`)
  await type(' ')
  await wait(`${currentWord}!==${JSON.stringify(firstWord)}`)
  // An explicit restart must clear the restored answer, unlike resuming the session.
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,modifiers:2})
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,modifiers:0})
  await wait(`${currentWord}===${JSON.stringify(firstWord)} && ${inputText}===''`)
  await type(firstWord); await type(' ')
  await wait(`${currentWord}!==${JSON.stringify(firstWord)}`)
  const secondWord = await evaluate(currentWord)
  await send('Page.reload',{ignoreCache:true})
  await wait(`document.querySelector('.typing-core') && ${currentWord}===${JSON.stringify(secondWord)}`)
  await type(secondWord); await type(' ')
  await wait(`${currentWord}!==${JSON.stringify(secondWord)}`)
  const thirdWord = await evaluate(currentWord)
  await evaluate("document.querySelector('a[href=\"/words\"]').click()")
  await resumeFromHome()
  assert.equal(await evaluate(currentWord),thirdWord)
  const partial = thirdWord.slice(0,2)
  await type(partial)
  // Close the actual native window: its flush handshake must capture partial input.
  await restartNative()
  await resumeFromHome()
  assert.equal(await evaluate(currentWord),thirdWord)
  assert.equal(await evaluate(inputText),partial)
  const resumed = await cache()
  assert.equal(resumed.val.practiceData.index,2)

  // Finish the seven-word group and resume inside its spelling substep.
  await type(thirdWord.slice(partial.length)); await type(' ')
  for (let index=3;index<7;index++) {
    const word = await evaluate(currentWord)
    await type(word); await type(' ')
    await delay(50)
  }
  const loopStart = await evaluate("JSON.parse(localStorage.getItem('PracticeSaveWord:pending'))")
  assert.ok(loopStart.val.sessionSnapshot.cursor.loop)
  const loopWord = loopStart.val.practiceData.wordsStr[loopStart.val.practiceData.index]
  await type(loopWord)
  await wait(`${inputText}===${JSON.stringify(loopWord)}`)
  const loopCheckpoint = await evaluate("JSON.parse(localStorage.getItem('PracticeSaveWord:pending'))")
  assert.ok(loopCheckpoint.val.sessionSnapshot.cursor.loop)
  assert.equal(loopCheckpoint.val.practiceData.typingCheckpoint.judged,false)
  await send('Page.reload',{ignoreCache:true})
  await wait(`${inputText}===${JSON.stringify(loopWord)}`)
  assert.equal(await evaluate("!!document.querySelector('.typing-core.review-pending')"),true)
  await delay(700)
  assert.ok((await cache()).val.sessionSnapshot.cursor.loop)

  await send('Page.navigate',{url:'http://localhost:5567/setting?index=4'})
  await wait("document.querySelector('.tts-voice-select')")
  const voices = await evaluate("fetch('/api/local-voices').then(r=>r.json()).then(r=>r.voices)")
  assert.ok(voices.length>0)
  const voiceName = voices[0].name
  await wait(`document.querySelector('.tts-voice-select').textContent.includes('自动选择')`)
  await evaluate("document.querySelector('.tts-voice-select .select__wrapper').click()")
  await wait(`!![...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(voiceName)}))`)
  await evaluate(`[...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(voiceName)})).click()`)
  await wait(`document.querySelector('.tts-voice-select .select__label').textContent.includes(${JSON.stringify(voiceName)})`)
  await evaluate("window.__played=[];const original=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){this.addEventListener('playing',()=>window.__played.push(this),{once:true});return original.call(this)}")
  await evaluate("document.querySelector('.tts-voice-select .select__wrapper').click()")
  await evaluate(`[...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(voiceName)})).querySelector('.icon-wrapper').click()`)
  await wait("window.__played.some(a=>a.src.startsWith('blob:')&&a.currentTime>0.1&&a.duration>0)")
  await restartNative()
  await wait("location.pathname==='/words' && document.querySelector('#dict-local-ielts')")
  await send('Page.navigate',{url:'http://localhost:5567/setting?index=4'})
  await wait(`document.querySelector('.tts-voice-select .select__label')?.textContent.includes(${JSON.stringify(voiceName)})`)
  await send('Page.reload',{ignoreCache:true})
  await wait(`document.querySelector('.tts-voice-select .select__label')?.textContent.includes(${JSON.stringify(voiceName)})`)
  const speech = await evaluate(`(async()=>{const query=new URLSearchParams({text:'The next word is ready.',voice:${JSON.stringify(voiceName)}});const valid=await fetch('/api/local-speech?'+query);query.set('voice','Not an installed voice');const invalid=await fetch('/api/local-speech?'+query);return{valid:valid.status,bytes:(await valid.arrayBuffer()).byteLength,invalid:invalid.status}})()`)
  assert.equal(speech.valid,200); assert.ok(speech.bytes>44); assert.equal(speech.invalid,503)
  assert.deepEqual(errors,[])
  const result={firstWord,secondWord,thirdWord,reloadCompletedInput:true,explicitRestartClearsInput:true,reloadAdvancedWord:true,routeResume:true,nativeClosePartialInput:partial,loopResume:true,windowsVoice:voiceName,voicePreviewPlayed:true,voiceSelectionPersisted:true,speech,applicationErrors:errors.length}
  await writeFile('.local/desktop-regression-results.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result,null,2))
} finally { socket?.close() }
