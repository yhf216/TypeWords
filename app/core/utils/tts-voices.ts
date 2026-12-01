import { EDGE_VOICE_PREFIX, type OnlineVoice } from '../../../shared/online-voices.ts'

export const WINDOWS_VOICE_PREFIX = 'windows:'
export type TtsVoiceOption = { name: string; value: string; lang: string; localService: boolean; gender?: string; provider?: 'edge'; disabled?: boolean }

export function getWindowsVoiceName(value = ''): string {
  return value.startsWith(WINDOWS_VOICE_PREFIX) ? value.slice(WINDOWS_VOICE_PREFIX.length) : ''
}

export function combineTtsVoices(browser: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>[], windows: { name: string; lang: string }[], online: readonly OnlineVoice[] = [], allowNetwork = false): TtsVoiceOption[] {
  return [
    ...windows.filter(v => /^en(?:-|_)/i.test(v.lang)).map(v => ({ ...v, value: WINDOWS_VOICE_PREFIX + v.name, localService: true })),
    ...online.map(v => ({ name: v.name, lang: v.lang, gender: v.gender, value: EDGE_VOICE_PREFIX + v.shortName, localService: false, provider: 'edge' as const, disabled: !allowNetwork })),
    ...browser.filter(v => /^en(?:-|_)/i.test(v.lang)).map(v => ({ ...v, name: v.name, lang: v.lang, localService: v.localService, value: v.name, disabled: !v.localService && !allowNetwork })),
  ].sort((a, b) => Number(b.localService) - Number(a.localService))
}
