import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, rename, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'

const pending = new Map<string, Promise<Buffer>>()

export default defineEventHandler(async event => {
  if (process.platform !== 'win32') throw createError({ statusCode: 501, statusMessage: 'Local Windows speech is unavailable' })
  const text = String(getQuery(event).text ?? '').trim()
  const voice = String(getQuery(event).voice ?? '')
  const lang = getQuery(event).lang === 'en-GB' ? 'en-GB' : 'en-US'
  if (!text || text.length > 2000) throw createError({ statusCode: 400, statusMessage: 'Speech text must contain 1 to 2000 characters' })
  if (voice.length > 200) throw createError({ statusCode: 400, statusMessage: 'Voice name is too long' })
  const key = createHash('sha256').update(JSON.stringify(['windows-en-v2', voice, lang, text])).digest('hex')
  const directory = resolve(process.cwd(), '.local/tts-cache')
  const destination = join(directory, `${key}.wav`)
  async function generate() {
    await mkdir(directory, { recursive: true })
    try { if ((await stat(destination)).size > 44) return await readFile(destination) } catch {}
    const temporary = join(directory, `${key}.tmp.wav`)
    await new Promise<void>((accept, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', resolve(process.cwd(), 'scripts/windows-speech.ps1')], {
        windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], timeout: 15000,
      })
      let error = ''
      child.stderr.on('data', chunk => { error += chunk.toString().slice(0, 2000) })
      child.on('error', reject)
      child.on('close', code => code === 0 ? accept() : reject(new Error(error || 'Windows speech failed')))
      child.stdin.on('error', () => {})
      child.stdin.end(JSON.stringify({ text, voice, lang, output: temporary }), 'utf8')
    })
    await rename(temporary, destination)
    return await readFile(destination)
  }
  if (!pending.has(key)) {
    if (pending.size >= 4) throw createError({ statusCode: 429, statusMessage: 'Speech is busy; please retry' })
    pending.set(key, generate().catch(async error => {
      await rm(join(directory, `${key}.tmp.wav`), { force: true }).catch(() => {})
      throw error
    }).finally(() => pending.delete(key)))
  }
  try {
    const audio = await pending.get(key)!
    setHeader(event, 'Content-Type', 'audio/wav')
    setHeader(event, 'Cache-Control', 'private, max-age=31536000, immutable')
    return audio
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Local English speech could not be generated' })
  }
})
