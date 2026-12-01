import { resolve } from 'node:path'
import { access } from 'node:fs/promises'

export function onlineSpeechPython() {
  return resolve(process.cwd(), '.local/online-tts-venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
}

export async function onlineSpeechAvailable() {
  try { await access(onlineSpeechPython()); return true } catch { return false }
}
