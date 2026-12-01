/** Speech helpers kept independent of Vue so browser failure modes can be tested. */
export function getSpeechVoices(synth: SpeechSynthesis, timeout = 1500): Promise<SpeechSynthesisVoice[]> {
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout>
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      synth.removeEventListener('voiceschanged', changed)
      resolve(synth.getVoices())
    }
    const changed = () => { if (synth.getVoices().length) finish() }
    synth.addEventListener('voiceschanged', changed)
    timer = setTimeout(finish, timeout)
    changed()
  })
}

export function rankSpeechVoices(voices: SpeechSynthesisVoice[], preferred = '', lang = 'en-US', allowNetwork = true) {
  const english = voices.filter(voice => /^en(?:-|_)/i.test(voice.lang) && (allowNetwork || voice.localService))
  return [...english].sort((a, b) =>
    Number(b.name === preferred) - Number(a.name === preferred) ||
    Number(b.localService) - Number(a.localService) ||
    Number(b.lang === lang) - Number(a.lang === lang)
  )
}

let cancelActiveSpeech: (() => void) | undefined
let activeUtterance: SpeechSynthesisUtterance | undefined

export function cancelBrowserSpeech() {
  cancelActiveSpeech?.()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  activeUtterance = undefined
}

export async function speakWithBrowser(text: string, options: {
  isCurrent: () => boolean
  rate: number
  volume: number
  pitch?: number
  lang: string
  voiceName?: string
  allowNetwork?: boolean
  onPlay?: () => void
}): Promise<boolean> {
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return false
  const synth = speechSynthesis
  const ranked = rankSpeechVoices(await getSpeechVoices(synth), options.voiceName, options.lang, options.allowNetwork !== false)
  const candidates: (SpeechSynthesisVoice | undefined)[] = []
  if (ranked[0]) candidates.push(ranked[0])
  const local = ranked.find(voice => voice.localService && voice !== ranked[0])
  if (local) candidates.push(local)
  if (!candidates.length && options.allowNetwork === false) return false
  if (!candidates.length) candidates.push(undefined)
  for (const voice of candidates) {
    if (!options.isCurrent()) return false
    const ok = await new Promise<boolean>(resolve => {
      let finished = false
      let timer: ReturnType<typeof setTimeout>
      const utterance = new SpeechSynthesisUtterance(text)
      const finish = (success: boolean) => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        utterance.onstart = utterance.onend = utterance.onerror = null
        if (cancelActiveSpeech === cancel) cancelActiveSpeech = undefined
        if (activeUtterance === utterance) activeUtterance = undefined
        resolve(success && options.isCurrent())
      }
      const cancel = () => finish(false)
      cancelActiveSpeech = cancel
      activeUtterance = utterance
      utterance.lang = options.lang
      utterance.rate = options.rate
      utterance.volume = options.volume
      utterance.pitch = options.pitch ?? 1
      if (voice) utterance.voice = voice
      utterance.onstart = () => {
        if (!options.isCurrent()) { finish(false); return }
        clearTimeout(timer)
        options.onPlay?.()
        timer = setTimeout(() => { finish(false); synth.cancel() }, Math.min(120000, 12000 + text.length * 180 / options.rate))
      }
      utterance.onend = () => finish(true)
      utterance.onerror = () => finish(false)
      timer = setTimeout(() => { finish(false); synth.cancel() }, 2500)
      try {
        synth.cancel()
        synth.resume()
        synth.speak(utterance)
      } catch { finish(false) }
    })
    if (ok) return true
  }
  return false
}
