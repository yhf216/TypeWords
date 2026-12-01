// Start the disposable desktop-candidate host with --debug-port 9228 before running.
// node scripts/smoke-online-speech.mjs --test-profile
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { connectDesktopTest, delay } from './lib/desktop-test-client.mjs'

const client=await connectDesktopTest()
const {send,evaluate,wait}=client
const setting="document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$pinia._s.get('setting')"
async function openVoices(){
  await evaluate("{const wrapper=document.querySelector('.tts-voice-select .select__wrapper');if(!wrapper.classList.contains('active'))wrapper.click()}")
  await wait("document.querySelector('.tts-voice-select .select__wrapper.active')&&!!document.querySelector('.select__dropdown .option')")
}
async function choose(name){
  await openVoices()
  await wait(`!![...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(name)}))`)
  await evaluate(`[...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(name)})).click()`)
  await wait(`document.querySelector('.tts-voice-select .select__label').textContent.includes(${JSON.stringify(name)})`)
}
async function preview(name){
  await evaluate("window.__played=[]")
  await openVoices()
  await evaluate(`[...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes(${JSON.stringify(name)})).querySelector('.icon-wrapper').click()`)
}
async function post(voice,text,allowNetwork){
  const response=await fetch('http://localhost:5567/api/online-speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({voice,text,allowNetwork})})
  const audio=Buffer.from(await response.arrayBuffer())
  return {status:response.status,cache:response.headers.get('x-typewords-speech-cache'),voice:response.headers.get('x-typewords-speech-voice'),bytes:audio.length,hash:createHash('sha256').update(audio).digest('hex')}
}
try{
  await send('Page.navigate',{url:'about:blank'});await wait("location.href==='about:blank'")
  await send('Storage.clearDataForOrigin',{origin:'http://localhost:5567',storageTypes:'all'})
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    try{localStorage.setItem('tour-guide','1')}catch{}
    window.__played=[];window.__speechRequests=[];window.__blobs={};
    const originalFetch=window.fetch;
    window.fetch=async function(url,options){
      const path=String(url);
      const request={url:path,body:options?.body?JSON.parse(options.body):null};
      if(path.includes('/api/online-speech')||path.includes('/api/local-speech'))window.__speechRequests.push(request);
      const response=await originalFetch.call(this,url,options);
      const originalBlob=response.blob.bind(response);
      response.blob=async()=>{const blob=await originalBlob();blob.__speech={voice:response.headers.get('x-typewords-speech-voice'),text:request.body?.text,url:path,mime:blob.type};return blob};
      return response;
    };
    const originalUrl=URL.createObjectURL;
    URL.createObjectURL=function(blob){const url=originalUrl.call(URL,blob);window.__blobs[url]=blob.__speech;return url};
    const originalPlay=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){this.addEventListener('playing',()=>window.__played.push({meta:window.__blobs[this.src],audio:this}),{once:true});return originalPlay.call(this)};
  `})
  await send('Page.navigate',{url:'http://localhost:5567/setting?index=4'})
  await wait("document.querySelector('.tts-online-switch')&&document.querySelector('.tts-voice-select')")
  assert.equal(await evaluate(`${setting}.ttsOnlineEnabled`),false)
  await evaluate("document.querySelector('.tts-voice-select .select__wrapper').click()")
  await wait("[...document.querySelectorAll('.select__dropdown .option')].some(e=>e.textContent.includes('Sonia'))")
  assert.equal(await evaluate("[...document.querySelectorAll('.select__dropdown .option')].find(e=>e.textContent.includes('Sonia')).classList.contains('is-disabled')"),true)
  await evaluate("document.querySelector('.tts-voice-select .select__wrapper').click();document.querySelector('.tts-online-switch').click()")
  await wait(`${setting}.ttsOnlineEnabled===true`)
  await choose('Sonia');await preview('Sonia')
  await wait("window.__played.some(p=>p.meta?.voice==='en-GB-SoniaNeural'&&p.meta.mime==='audio/mpeg'&&p.audio.currentTime>0.1)")
  await choose('Jenny');await preview('Jenny')
  await wait("window.__played.some(p=>p.meta?.voice==='en-US-JennyNeural'&&p.audio.currentTime>0.1)")
  // A unique phrase proves the live provider works even when previous runs populated the cache.
  const text=`Natural speech makes English practice clearer. Check ${Date.now()}.`
  const british=await post('edge:en-GB-SoniaNeural',text,true)
  const american=await post('edge:en-US-JennyNeural',text,true)
  assert.equal(british.status,200);assert.equal(american.status,200)
  assert.equal(british.cache,'miss');assert.equal(american.cache,'miss')
  assert.ok(british.bytes>1000&&american.bytes>1000);assert.notEqual(british.hash,american.hash)
  const offlineCache=await post('edge:en-GB-SoniaNeural',text,false)
  assert.equal(offlineCache.cache,'hit');assert.equal(offlineCache.hash,british.hash)
  assert.equal((await post('edge:en-GB-SoniaNeural',`Uncached permission check ${Date.now()}`,false)).status,503)
  assert.equal((await post('edge:unknown',text,true)).status,400)
  const decodedDuration=await evaluate(`(async()=>{const response=await fetch('/api/online-speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({voice:'edge:en-GB-SoniaNeural',text:${JSON.stringify(text)},allowNetwork:false})});const context=new OfflineAudioContext(1,1,24000);return (await context.decodeAudioData(await response.arrayBuffer())).duration})()`)
  assert.ok(decodedDuration>0)
  // Simulate a provider failure without changing the actual network or personal settings.
  await choose('Sonia')
  client.listeners.push((method,params)=>{if(method==='Fetch.requestPaused')void send('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:503,body:Buffer.from('{}').toString('base64')}).catch(error=>client.errors.push(String(error)))})
  await send('Fetch.enable',{patterns:[{urlPattern:'*://localhost:5567/api/online-speech',requestStage:'Request'}]})
  await preview('Sonia')
  await wait("window.__played.some(p=>p.meta?.mime==='audio/wav'&&p.meta.url.includes('/api/local-speech')&&p.audio.currentTime>0.1)")
  await send('Fetch.disable')
  await evaluate("document.querySelector('.tts-online-switch').click()")
  await delay(1200)
  await send('Page.reload',{ignoreCache:true})
  await wait("document.querySelector('.tts-voice-select .select__label')?.textContent.includes('Sonia')")
  assert.equal(await evaluate(`${setting}.ttsOnlineEnabled`),false)
  assert.equal(await evaluate(`${setting}.ttsVoiceMap.some(v=>v.voice==='edge:en-GB-SoniaNeural')`),true)
  await evaluate("document.querySelector('.tts-online-switch').click()")
  // A full CDP navigation reloads the app; allow the existing debounced settings save to finish.
  await delay(1200)
  await send('Page.navigate',{url:'http://localhost:5567/words'})
  await wait("document.querySelector('#dict-local-ielts')")
  assert.equal(await evaluate(`${setting}.ttsOnlineEnabled`),true)
  await evaluate("document.querySelector('#dict-local-ielts').click()")
  await wait("document.querySelector('#study')&&!document.querySelector('#study').classList.contains('disabled')")
  await evaluate("document.querySelector('#study').click()")
  await wait("[...document.querySelectorAll('.base-button')].some(b=>b.innerText.trim()==='确认')")
  await evaluate("[...document.querySelectorAll('.base-button')].find(b=>b.innerText.trim()==='确认').click()")
  await wait("location.pathname.includes('/practice-words/')&&window.__played.some(p=>p.meta?.voice==='en-GB-SoniaNeural'&&p.meta.text==='cancel'&&p.audio.currentTime>0.1)")
  await evaluate("window.__played=[];document.querySelector('.word-meta .typing-sentence .icon-wrapper').click()")
  await wait("window.__played.some(p=>p.meta?.voice==='en-GB-SoniaNeural'&&p.meta.text?.includes(' ')&&p.audio.currentTime>0.1)")
  assert.deepEqual(client.errors,[])
  const result={onlineDisabledByDefault:true,britishVoicePlayed:true,americanVoicePlayed:true,british,american,offlineCacheWorks:true,decodedDuration,providerFailurePlayedLocalWav:true,selectionAndPermissionPersist:true,wordAndSentenceUseSelectedVoice:true,applicationErrors:0}
  await writeFile('.local/online-speech-results.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result,null,2))
}finally{client.close()}
