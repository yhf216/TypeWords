import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'

const run = promisify(execFile)
let cached: Promise<{ name: string; lang: string }[]> | undefined

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, max-age=60')
  if (process.platform !== 'win32') return { voices: [] }
  if (!cached) {
    cached = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', resolve(process.cwd(), 'scripts/windows-speech.ps1'), '-ListVoices'], {
      windowsHide: true, timeout: 15000, encoding: 'utf8', maxBuffer: 65536,
    }).then(({ stdout }) => JSON.parse(stdout.replace(/^\uFEFF/, '').trim())).catch(error => { cached = undefined; throw error })
    // Refresh installations without starting a PowerShell process for every settings visit.
    setTimeout(() => { cached = undefined }, 60000).unref()
  }
  try { return { voices: await cached } }
  catch { throw createError({ statusCode: 503, statusMessage: 'Local English voices are unavailable' }) }
})
