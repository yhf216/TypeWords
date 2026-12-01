import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, rename, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'
import { getOnlineVoice } from '../../shared/online-voices'
import { onlineSpeechPython, onlineSpeechAvailable } from '../utils/online-speech'

const pending = new Map<string, Promise<Buffer>>()

export default defineEventHandler(async event => {
  const origin = getHeader(event, 'origin')
  if (origin && origin !== getRequestURL(event).origin) throw createError({ statusCode: 403, statusMessage: 'Same-origin request required' })
  const raw = await readRawBody(event)
  if (!raw || Buffer.byteLength(raw) > 12000) throw createError({ statusCode: 400, statusMessage: 'Invalid speech request' })
  let body: { text?: unknown; voice?: unknown; allowNetwork?: unknown }
  try { body = JSON.parse(raw) } catch { throw createError({ statusCode: 400, statusMessage: 'Invalid JSON' }) }
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  const voice = typeof body?.voice === 'string' ? getOnlineVoice(body.voice) : undefined
  if (!text || text.length > 2000 || !voice) throw createError({ statusCode: 400, statusMessage: 'Invalid text or voice' })
  const key = createHash('sha256').update(JSON.stringify(['edge-v1', voice.shortName, text])).digest('hex')
  const directory = resolve(process.cwd(), '.local/tts-cache/online')
  const destination = join(directory, `${key}.mp3`)
  const serve = (audio: Buffer, cached: boolean) => {
    setHeader(event, 'Content-Type', 'audio/mpeg')
    setHeader(event, 'Cache-Control', 'private, no-store')
    setHeader(event, 'X-TypeWords-Speech-Voice', voice.shortName)
    setHeader(event, 'X-TypeWords-Speech-Cache', cached ? 'hit' : 'miss')
    return audio
  }
  try { if ((await stat(destination)).size > 256) return serve(await readFile(destination), true) } catch {}
  // Cached audio remains usable offline, but an uncached request requires explicit permission.
  if (body.allowNetwork !== true) throw createError({ statusCode: 503, statusMessage: 'Online speech is disabled and no cached audio exists' })
  if (!await onlineSpeechAvailable()) throw createError({ statusCode: 503, statusMessage: 'Online speech is not installed' })
  if (!pending.has(key)) {
    if (pending.size >= 2) throw createError({ statusCode: 429, statusMessage: 'Online speech is busy' })
    const generate = async () => {
      await mkdir(directory, { recursive: true })
      const temporary = join(directory, `${key}.tmp.mp3`)
      try {
        await new Promise<void>((accept, reject) => {
          const child = spawn(onlineSpeechPython(), ['-I', resolve(process.cwd(), 'scripts/online-speech.py')], {
            windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], timeout: 8500,
          })
          let error = ''
          child.stderr.on('data', chunk => { error = (error + chunk.toString()).slice(-2000) })
          child.on('error', reject)
          child.on('close', code => code === 0 ? accept() : reject(new Error(error || 'Online speech failed')))
          child.stdin.on('error', () => {})
          child.stdin.end(JSON.stringify({ text, voice: voice.shortName, output: temporary }), 'utf8')
        })
        if ((await stat(temporary)).size <= 256) throw new Error('No speech audio received')
        await rename(temporary, destination)
        return await readFile(destination)
      } finally { await rm(temporary, { force: true }).catch(() => {}) }
    }
    pending.set(key, generate().finally(() => pending.delete(key)))
  }
  try { return serve(await pending.get(key)!, false) }
  catch { throw createError({ statusCode: 503, statusMessage: 'Online speech is unavailable; use a local voice' }) }
})
