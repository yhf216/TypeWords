// Requires the disposable desktop-candidate on CDP 9228. Never uses the personal profile.
// node scripts/smoke-review-spelling.mjs --test-profile
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { connectDesktopTest, delay } from './lib/desktop-test-client.mjs'

const client = await connectDesktopTest()
const { send, evaluate, wait } = client
const setting = "document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$pinia._s.get('setting')"
const core = "window.__typingCore()"
const checkpoint = `${core}.getCheckpoint()`
const input = `${checkpoint}.input`
const target = `${checkpoint}.word`
const pending = "document.querySelector('.typing-core.review-pending')"
const red = "document.querySelector('.typing-core.review-incorrect')"
const green = "document.querySelector('.typing-core.review-correct')"
async function type(text) {
  for (const key of text) {
    const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key'+key.toUpperCase() : ''
    const windowsVirtualKeyCode = key === ' ' ? 32 : key.toUpperCase().charCodeAt(0)
    await send('Input.dispatchKeyEvent', {type:'keyDown',key,code,text:key,windowsVirtualKeyCode,modifiers:0})
    await send('Input.dispatchKeyEvent', {type:'keyUp',key,code,windowsVirtualKeyCode,modifiers:0})
  }
}
async function backspace() {
  await send('Input.dispatchKeyEvent', {type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8})
  await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8})
}
async function clearInput() {
  const length = (await evaluate(input)).length
  for (let n=0;n<length;n++) await backspace()
  await wait(`${input}===''`)
}
async function assertNeutral(expected) {
  await wait(`${pending}&&${input}===${JSON.stringify(expected)}`)
  assert.equal(await evaluate("!!document.querySelector('.typing-core .input,.typing-core .wrong,.typing-core.is-wrong')"),false)
  assert.equal(await evaluate(`${checkpoint}.judged`),false)
}
async function wrongCount() {
  return await evaluate("JSON.parse(localStorage.getItem('PracticeSaveWord:pending')).val.practiceData.wrongTimes")
}
try {
  await send('Page.navigate',{url:'about:blank'}); await wait("location.href==='about:blank'")
  await send('Storage.clearDataForOrigin',{origin:'http://localhost:5567',storageTypes:'all'})
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    try{localStorage.setItem('tour-guide','1')}catch{}
    // Read the component's public checkpoint API without relying on development-only DOM properties.
    window.__typingCore=()=>{
      function visit(node){
        if(!node||typeof node!=='object')return;
        if(node.component){
          if(node.component.exposed?.getInputStatus)return node.component.exposed;
          const found=visit(node.component.subTree);if(found)return found;
        }
        if(node.suspense){const found=visit(node.suspense.activeBranch);if(found)return found;}
        if(Array.isArray(node.children))for(const child of node.children){const found=visit(child);if(found)return found;}
      }
      return visit(document.querySelector('#__nuxt')?.__vue_app__?._container?._vnode);
    };
  `})
  await send('Page.navigate',{url:'http://localhost:5567/setting?index=2'})
  await wait("document.querySelector('.review-check-manual.is-checked')")
  assert.equal(await evaluate(`${setting}.reviewCheckMode`),'manual')
  await evaluate("document.querySelector('.review-check-auto').click()")
  await delay(1200); await send('Page.reload',{ignoreCache:true})
  await wait("document.querySelector('.review-check-auto.is-checked')")
  await evaluate("document.querySelector('.review-check-manual').click()")
  await delay(1200)
  await send('Page.navigate',{url:'http://localhost:5567/words'})
  await wait("document.querySelector('#dict-local-ielts')")
  await evaluate("document.querySelector('#dict-local-ielts').click()")
  await wait("document.querySelector('#study')&&!document.querySelector('#study').classList.contains('disabled')")
  await evaluate("document.querySelector('#study').click()")
  await wait("[...document.querySelectorAll('.base-button')].some(b=>b.innerText.trim()==='确认')")
  await evaluate("[...document.querySelectorAll('.base-button')].find(b=>b.innerText.trim()==='确认').click()")
  await wait("document.querySelector('.typing-core')&&window.__typingCore()?.getCheckpoint")
  await evaluate(`Object.assign(${setting},{autoNextWord:false,repeatCount:1,spaceCooldownTime:0,wordSound:false,autoPlayFirstSentence:false,keyboardSound:false,effectSound:false,practiceSentence:false,first:false,ignoreCase:true})`)
  const first = await evaluate(target)
  await type(first[0]); await wait("document.querySelector('.typing-core .input')")
  assert.equal(await evaluate(`!!${pending}`),false)
  await type('z'); await wait("document.querySelector('.typing-core .wrong')")
  await clearInput()
  for (let n=0;n<7;n++) {
    const word = await evaluate(target)
    await type(word); await type(' ')
    await wait(`${target}!==${JSON.stringify(word)}||${pending}`)
  }
  await wait(pending)
  const word = await evaluate(target)
  const wrongWord = 'z'+word.slice(1)
  const before = await wrongCount()
  await type('z'); await assertNeutral('z')
  await type(wrongWord.slice(1)); await assertNeutral(wrongWord)
  assert.equal(await wrongCount(),before)
  await type(' '); await wait(red)
  assert.equal(await wrongCount(),before+1)
  assert.equal(await evaluate(target),word)
  assert.equal(await evaluate("[...document.querySelectorAll('.typing-core .l')].every(e=>e.classList.contains('wrong'))"),true)
  await send('Page.reload',{ignoreCache:true}); await wait(red)
  assert.equal(await evaluate(input),wrongWord)
  await backspace(); await assertNeutral(wrongWord.slice(0,-1))
  await clearInput()
  await evaluate(`${setting}.autoNextWord=true`); await delay(1200)
  await type(word.toUpperCase()); await assertNeutral(word.toUpperCase())
  await send('Page.reload',{ignoreCache:true}); await wait(pending)
  await delay(600)
  assert.equal(await evaluate(target),word)
  await assertNeutral(word.toUpperCase())
  await evaluate(`${setting}.autoNextWord=false`); await delay(1200)
  await type(' '); await wait(green)
  assert.equal(await evaluate(target),word)
  await type(' '); await wait(`${target}!==${JSON.stringify(word)}&&${pending}`)

  // Manual submission accepts incomplete and overlong answers without revealing a verdict early.
  const next = await evaluate(target)
  await type(next+'x'); await assertNeutral(next+'x'); await type(' '); await wait(red)
  await clearInput(); await type(next.slice(0,2)); await assertNeutral(next.slice(0,2))
  await type(' '); await wait(red); await clearInput()
  await evaluate(`${setting}.reviewCheckMode='auto'`); await delay(1200)
  const incorrect = 'z'+next.slice(1)
  await type(incorrect.slice(0,-1)); await assertNeutral(incorrect.slice(0,-1))
  await type(incorrect.slice(-1)); await wait(red)
  await clearInput(); await type(next.slice(0,-1)); await assertNeutral(next.slice(0,-1))
  await type(next.slice(-1)); await wait(green)
  await send('Page.reload',{ignoreCache:true}); await wait(green)
  assert.equal(await evaluate(input),next)
  assert.deepEqual(client.errors,[])
  const result = {defaultManual:true,settingChoicePersists:true,learningFeedbackUnchanged:true,reviewTypingNeutral:true,noEarlyWrongCount:true,manualWholeWordCheck:true,incorrectWholeWordRed:true,correctWholeWordGreen:true,backspaceClearsVerdict:true,wrongVerdictRestored:true,unsubmittedAnswerRestoredWithoutAutoAdvance:true,manualShortAndLongAnswers:true,automaticWholeWordCheck:true,automaticVerdictRestored:true,applicationErrors:0}
  await writeFile('.local/review-spelling-results.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result,null,2))
} finally { client.close() }
