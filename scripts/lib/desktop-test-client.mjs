import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
export const delay = ms => new Promise(resolve => setTimeout(resolve,ms))

export async function connectDesktopTest(port=9228) {
  if (!process.argv.includes('--test-profile')) throw new Error('This test clears disposable site data. Pass --test-profile explicitly.')
  const profile = resolve('.local/desktop-test-profile')
  const desktop = resolve('.local/desktop-candidate/TypeWords.Desktop.exe')
  const pid = Number((await readFile(resolve(profile,'desktop.pid'),'utf8')).trim())
  assert.ok(Number.isInteger(pid)&&pid>0)
  const quote = value => "'"+value.replaceAll("'","''")+"'"
  await promisify(execFile)('powershell.exe',['-NoProfile','-Command',`$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}';if($p.ExecutablePath -ne ${quote(desktop)} -or -not $p.CommandLine.Contains(${quote(profile)})){exit 1}`],{windowsHide:true})
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page')
  assert.ok(target)
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
  const pending = new Map(), errors=[], listeners=[]
  let id=0
  socket.onmessage = event => {
    const message=JSON.parse(event.data)
    if(message.id&&pending.has(message.id)){
      const action=pending.get(message.id);pending.delete(message.id)
      message.error?action.reject(new Error(JSON.stringify(message.error))):action.resolve(message.result)
    }
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails)
    if(message.method==='Runtime.consoleAPICalled'&&message.params.args.some(arg=>String(arg.value).includes('Vue错误:')))errors.push(message.params.args)
    for(const listener of listeners)listener(message.method,message.params)
  }
  function send(method,params={}) {return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}))})}
  async function evaluate(expression){const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value}
  async function wait(expression){for(let i=0;i<200;i++){if(await evaluate(expression))return;await delay(100)}throw new Error(`Timed out: ${expression}; ${await evaluate('document.body.innerText.slice(0,600)')}`)}
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable')
  return {send,evaluate,wait,errors,listeners,close:()=>socket.close()}
}
