import { onMounted, watchEffect } from 'vue'
import { useSettingStore } from '../stores/setting'
import { ref } from 'vue'

import { ENV, PronunciationApi, SoundFileOptions } from '../config/env'
import { Toast } from '@/base'
import { withAppBaseURL } from '../utils/base-url'
import { cancelBrowserSpeech, speakWithBrowser } from '../utils/speech'
import { getWindowsVoiceName } from '../utils/tts-voices'
import { EDGE_VOICE_PREFIX, getOnlineVoice, resolveOnlineVoice } from '../../../shared/online-voices'

/**
 * 获取当前浏览器的 OS+浏览器 组合 key，用于 ttsVoiceMap 的索引
 * 返回如 "mac+chrome" / "windows+edge" / "ios+safari" 等固定组合
 */
export function getBrowserKey(): string {
  if (typeof navigator === 'undefined') return 'unknown+unknown'
  const ua = navigator.userAgent

  let os = 'unknown'
  if (/iPad|iPhone|iPod/.test(ua)) {
    os = 'ios'
  } else if (/Android/.test(ua)) {
    os = 'android'
  } else if (/Macintosh|Mac OS X/.test(ua)) {
    os = 'mac'
  } else if (/Windows/.test(ua)) {
    os = 'windows'
  } else if (/Linux/.test(ua)) {
    os = 'linux'
  }

  let browser = 'unknown'
  if (/Edg\//.test(ua)) {
    browser = 'edge'
  } else if (/OPR\/|Opera/.test(ua)) {
    browser = 'opera'
  } else if (/Chrome\//.test(ua)) {
    browser = 'chrome'
  } else if (/Firefox\//.test(ua)) {
    browser = 'firefox'
  } else if (/Safari\//.test(ua)) {
    browser = 'safari'
  }

  return `${os}+${browser}`
}

export function useSound(audioSrcList?: string[], audioFileLength?: number) {
  let audioList = ref<HTMLAudioElement[]>([])
  let audioLength = ref(1)
  let index = ref(0)

  onMounted(() => {
    if (audioSrcList) setAudio(audioSrcList, audioFileLength)
  })

  //这里同一个音频弄好几份是为了快速打字是，可同时发音
  function setAudio(audioSrcList2: string[], audioFileLength2?: number) {
    //@ts-ignore
    if (import.meta.server) return
    if (audioFileLength2) audioLength.value = audioFileLength2
    audioList.value = []
    for (let i = 0; i < audioLength.value; i++) {
      audioSrcList2.map(src => audioList.value.push(new Audio(ENV.RESOURCE_URL + src)))
    }
    index.value = 0
  }

  function play(volume: number = 100) {
    index.value++
    if (audioList.value.length > 1 && audioList.value.length !== audioLength.value) {
      let htmlAudioElement = audioList.value[index.value % audioList.value.length]
      if (htmlAudioElement) {
        htmlAudioElement.volume = volume / 100
        void htmlAudioElement.play().catch(() => {})
      }
    } else {
      let htmlAudioElement1 = audioList.value[index.value % audioLength.value]
      if (htmlAudioElement1) {
        htmlAudioElement1.volume = volume / 100
        void htmlAudioElement1.play().catch(() => {})
      }
    }
  }

  return { play, setAudio }
}

let keyboardPlayFn: ((volume: number) => void) | null = null
export function usePlayKeyboardAudio() {
  const settingStore = useSettingStore()

  if (!keyboardPlayFn) {
    const { play, setAudio } = useSound()

    watchEffect(() => {
      if (!settingStore.keyboardSound) return
      if (!SoundFileOptions.find(v => v.label === settingStore.keyboardSoundFile)) {
        settingStore.keyboardSoundFile = '机械键盘2'
      }
      let urlList = getAudioFileUrl(settingStore.keyboardSoundFile)
      setAudio(urlList, urlList.length === 1 ? 4 : 1)
    })

    keyboardPlayFn = play
  }

  function playAudio() {
    if (settingStore.keyboardSound) {
      keyboardPlayFn!(settingStore.keyboardSoundVolume)
    }
  }

  return playAudio
}

let playBeep = null
export function usePlayBeep() {
  const settingStore = useSettingStore()
  if (!playBeep) {
    const { play } = useSound([`/sound/beep.wav`], 1)
    playBeep = play
  }

  function playAudio() {
    if (settingStore.effectSound) {
      playBeep(settingStore.effectSoundVolume)
    }
  }

  return playAudio
}

export function usePlayCorrect() {
  const settingStore = useSettingStore()
  const { play } = useSound([`/sound/correct.wav`], 1)

  function playAudio() {
    if (settingStore.effectSound) {
      play(settingStore.effectSoundVolume)
    }
  }

  return playAudio
}

const activeWordPlayCountMap = new Map<string, number>()
let resetWordPlayCountTimer = -1

export function resetActiveWordPlayCount(word: string) {
  if (!word) return
  activeWordPlayCountMap.delete(word.trim().toLowerCase())
}

let cachedWordAudio: HTMLAudioElement | null = null
let wordPlaybackGeneration = 0
let stopAudio: (() => void) | undefined
let speechRequest: AbortController | undefined
let blobUrl: string | undefined

function getCachedWordAudio(): HTMLAudioElement | null {
  if (!cachedWordAudio && typeof Audio !== 'undefined') {
    cachedWordAudio = new Audio()
  }
  return cachedWordAudio
}

export function cancelWordPracticeAudio() {
  wordPlaybackGeneration++
  cancelBrowserSpeech()
  stopAudio?.()
  speechRequest?.abort()
  speechRequest = undefined
  if (blobUrl) URL.revokeObjectURL(blobUrl)
  blobUrl = undefined
  const wordAudio = getCachedWordAudio()
  if (wordAudio) {
    wordAudio.onended = null
    wordAudio.onerror = null
    wordAudio.onplay = null
    wordAudio.pause()
    try { wordAudio.currentTime = 0 } catch {}
  }
}

export interface TTsPlayOptions {
  rate?: number
  volume?: number
  pitch?: number
  lang?: string
  voiceName?: string
  allowNetwork?: boolean
  onEnd?: () => void
  onError?: () => void
  onPlay?: () => void
}

function playMedia(url: string, generation: number, options: TTsPlayOptions): Promise<boolean> {
  const audio = getCachedWordAudio()
  if (!audio || generation !== wordPlaybackGeneration) return Promise.resolve(false)
  return new Promise(resolve => {
    let finished = false
    let timer: ReturnType<typeof setTimeout>
    const finish = (ok: boolean) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      audio.onplay = audio.onended = audio.onerror = null
      if (stopAudio === cancel) stopAudio = undefined
      if (!ok) audio.pause()
      resolve(ok && generation === wordPlaybackGeneration)
    }
    const cancel = () => finish(false)
    stopAudio = cancel
    audio.onplay = () => {
      clearTimeout(timer)
      options.onPlay?.()
      timer = setTimeout(() => finish(false), 120000)
    }
    audio.onended = () => finish(true)
    audio.onerror = () => finish(false)
    audio.volume = Math.max(0, Math.min(1, options.volume ?? 1))
    audio.playbackRate = Math.max(0.25, Math.min(4, options.rate ?? 1))
    audio.src = url
    timer = setTimeout(() => finish(false), 5000)
    try { void audio.play().catch(() => finish(false)) } catch { finish(false) }
  })
}

async function requestSpeechAudio(url: string, generation: number, options: TTsPlayOptions, body?: object, timeout = 18000) {
  const controller = new AbortController()
  speechRequest = controller
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(withAppBaseURL(url), {
      signal: controller.signal,
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
    if (response.ok && generation === wordPlaybackGeneration) {
      const audio = await response.blob()
      if (generation === wordPlaybackGeneration) {
        if (blobUrl) URL.revokeObjectURL(blobUrl)
        blobUrl = URL.createObjectURL(audio)
        return await playMedia(blobUrl, generation, options)
      }
    }
  } catch {} finally {
    clearTimeout(timer)
    if (speechRequest === controller) speechRequest = undefined
  }
  return false
}

let lastOnlineFallbackNotice = 0
async function playSpeechFallback(text: string, generation: number, options: TTsPlayOptions, allowOnline: boolean) {
  const current = () => generation === wordPlaybackGeneration
  const windowsVoice = getWindowsVoiceName(options.voiceName)
  const onlineVoice = resolveOnlineVoice(options.voiceName, options.allowNetwork === true, options.lang)
  const onlineSelection = !!onlineVoice || !!getOnlineVoice(options.voiceName)
  let ok = false
  let browserTried = false
  const browserSpeech = async () => {
    browserTried = true
    try {
      return await speakWithBrowser(text, {
        isCurrent: current, rate: options.rate ?? 1, volume: options.volume ?? 1,
        pitch: options.pitch, lang: options.lang ?? 'en-US', voiceName: options.voiceName,
        allowNetwork: options.allowNetwork === true && !onlineSelection, onPlay: options.onPlay,
      })
    } catch { return false }
  }
  if (onlineVoice) {
    ok = await requestSpeechAudio('/api/online-speech', generation, options, {
      text, voice: EDGE_VOICE_PREFIX + onlineVoice.shortName,
      allowNetwork: typeof navigator === 'undefined' || navigator.onLine !== false,
    }, 9500)
  }
  if (!current()) return
  if (!ok && !windowsVoice && !onlineSelection) ok = await browserSpeech()
  if (!current()) return
  if (!ok) {
    const query = new URLSearchParams({ text, voice: windowsVoice, lang: options.lang ?? 'en-US' })
    ok = await requestSpeechAudio(`/api/local-speech?${query}`, generation, options)
    if (ok && onlineVoice && Date.now() - lastOnlineFallbackNotice > 30000) {
      lastOnlineFallbackNotice = Date.now()
      Toast.warning('在线语音暂不可用，已改用本地语音。')
    }
  }
  if (!current()) return
  if (!ok && !browserTried) ok = await browserSpeech()
  if (!current()) return
  if (!ok && allowOnline && options.allowNetwork) {
    ok = await playMedia(`${PronunciationApi}${encodeURIComponent(text)}&type=${options.lang === 'en-GB' ? 1 : 2}`, generation, options)
  }
  if (!current()) return
  if (ok) options.onEnd?.()
  else {
    Toast.error('发音失败，请检查音量和网络，或在音效设置中选择本地英文语音。')
    options.onError?.()
  }
}

export function usePlayWordAudio() {
  const settingStore = useSettingStore()

  onMounted(() => {
    // @ts-ignore SSR guard
    if (import.meta.server) return
    getCachedWordAudio()
  })

  function playAudio(word: string, handle: boolean = true, onEnd?: () => void, onPlay?: () => void) {
    const wordAudio = getCachedWordAudio()
    if (!word || !wordAudio) return
    cancelWordPracticeAudio()
    const generation = ++wordPlaybackGeneration
    let playbackRate = settingStore.wordSoundSpeed
    if (handle) {
      const key = word.trim().toLowerCase()
      const count = activeWordPlayCountMap.get(key) ?? 0
      if (count % 3 !== 0) {
        playbackRate = playbackRate * 0.75
        Toast.success('0.75倍速播放')
      } else {
        Toast.closeAll()
      }
      activeWordPlayCountMap.set(key, count + 1)

      //5秒后重置，以免隔了很久播放，还是0.75倍
      clearTimeout(resetWordPlayCountTimer)
      resetWordPlayCountTimer = setTimeout(() => {
        activeWordPlayCountMap.set(key, 0)
      }, 5000)
    }
    // console.log('playAudio-handle', handle, playbackRate)
    const options = {
      rate: playbackRate, volume: settingStore.wordSoundVolume / 100, onEnd, onPlay,
      lang: settingStore.soundType === 'uk' ? 'en-GB' : 'en-US',
      voiceName: settingStore.ttsVoiceMap?.find(v => v.key === getBrowserKey())?.voice,
      allowNetwork: settingStore.ttsOnlineEnabled,
    }
    if (resolveOnlineVoice(options.voiceName, options.allowNetwork, options.lang)) {
      void playSpeechFallback(word, generation, options, true).catch(() => {
        if (generation === wordPlaybackGeneration) Toast.error('暂时无法播放发音，请稍后重试。')
      })
      return
    }
    const url = `${PronunciationApi}${encodeURIComponent(word)}&type=${settingStore.soundType === 'uk' ? 1 : 2}`
    void playMedia(url, generation, options).then(ok => {
      if (generation !== wordPlaybackGeneration) return
      if (ok) onEnd?.()
      else return playSpeechFallback(word, generation, options, false)
    }).catch(() => { if (generation === wordPlaybackGeneration) Toast.error('暂时无法播放发音，请稍后重试。') })
  }

  return playAudio
}

export function useTTsPlayAudio() {
  const settingStore = useSettingStore()

  function play(text: string, options: TTsPlayOptions = {}) {
    if (!text) return
    cancelWordPracticeAudio()
    const generation = wordPlaybackGeneration
    void playSpeechFallback(text, generation, {
      rate: settingStore.wordSoundSpeed, volume: settingStore.wordSoundVolume / 100,
      lang: settingStore.soundType === 'uk' ? 'en-GB' : 'en-US',
      voiceName: settingStore.ttsVoiceMap?.find(v => v.key === getBrowserKey())?.voice,
      allowNetwork: settingStore.ttsOnlineEnabled,
      ...options,
    }, true).catch(() => {
      if (generation === wordPlaybackGeneration) {
        Toast.error('暂时无法播放发音，请稍后重试。')
        options.onError?.()
      }
    })
  }

  return play
}

export function usePlayAudio(url: string) {
  void new Audio(url).play().catch(() => {})
}

export function getAudioFileUrl(name: string) {
  if (name === '机械键盘') {
    return [
      `/sound/key-sounds/jixie/机械0.mp3`,
      `/sound/key-sounds/jixie/机械1.mp3`,
      `/sound/key-sounds/jixie/机械2.mp3`,
      `/sound/key-sounds/jixie/机械3.mp3`,
    ]
  } else {
    return [`/sound/key-sounds/${name}.mp3`]
  }
}
