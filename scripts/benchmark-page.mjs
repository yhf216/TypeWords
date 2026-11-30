// Run against a dedicated Chromium debugging profile, never a personal profile.
// node scripts/benchmark-page.mjs http://localhost:5567/words output.json [port]
import { writeFile } from 'node:fs/promises'
const url = process.argv[2] || 'http://localhost:5567/words'
const output = process.argv[3] || '.local/page-performance.json'
const port = process.argv[4] || '9227'
if (!process.argv.includes('--test-profile')) throw new Error('Use --test-profile only with a disposable debugging browser: this benchmark clears its site data.')
const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(page => page.type === 'page')
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
let nextId = 0
const pending = new Map()
socket.onmessage = event => {
  const message = JSON.parse(event.data)
  if (!message.id) return
  const action = pending.get(message.id)
  if (!action) return
  pending.delete(message.id)
  message.error ? action.reject(new Error(JSON.stringify(message.error))) : action.resolve(message.result)
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, {resolve,reject})
    socket.send(JSON.stringify({id,method,params}))
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {expression,returnByValue:true,awaitPromise:true})
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
try {
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', {cacheDisabled:true})
  await send('Page.addScriptToEvaluateOnNewDocument', {source:`
    try {localStorage.setItem('tour-guide','1');localStorage.setItem('tw_mini_qr_never_show','1')}catch{}
    window.__longTasks=[];
    new PerformanceObserver(list=>window.__longTasks.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});
    const observer=new MutationObserver(()=>{
      if(!window.__appReady&&document.querySelector('#dict-1')&&document.body.innerText.includes('今日任务')){
        window.__appReady=performance.now();observer.disconnect();
      }
    });
    observer.observe(document,{subtree:true,childList:true});
  `})
  const trials = []
  for (let trial = 1; trial <= 3; trial++) {
    await send('Page.navigate', {url:'about:blank'})
    await send('Storage.clearDataForOrigin', {origin:new URL(url).origin,storageTypes:'all'})
    await send('Page.navigate', {url})
    const deadline = Date.now() + 30000
    while (!await evaluate('!!window.__appReady')) {
      if (Date.now() > deadline) throw new Error('App did not become ready within 30 seconds')
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    await new Promise(resolve => setTimeout(resolve, 2200))
    const result = await evaluate(`({
      readyMs:window.__appReady,
      fcpMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      resources:performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin)).map(e=>({url:e.name.replace(location.origin,''),bytes:e.encodedBodySize,duration:e.duration})),
      longTaskMs:window.__longTasks.reduce((sum,n)=>sum+n,0),
      maxLongTaskMs:Math.max(0,...window.__longTasks),
      heapBytes:performance.memory?.usedJSHeapSize
    })`)
    trials.push({trial,...result,scriptBytes:result.resources.filter(r=>r.url.split('?')[0].endsWith('.js')).reduce((sum,r)=>sum+r.bytes,0)})
    console.log(JSON.stringify({trial,readyMs:result.readyMs,fcpMs:result.fcpMs,scriptBytes:trials.at(-1).scriptBytes,longTaskMs:result.longTaskMs}))
  }
  await writeFile(output,JSON.stringify({url,conditions:'fresh origin; disabled HTTP cache; 2.2 second post-ready resource observation',trials},null,2))
} finally {socket.close()}
