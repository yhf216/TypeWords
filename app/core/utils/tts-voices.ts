export const WINDOWS_VOICE_PREFIX = 'windows:'
export type TtsVoiceOption = { name: string; value: string; lang: string; localService: boolean }

export function getWindowsVoiceName(value = ''): string {
  return value.startsWith(WINDOWS_VOICE_PREFIX) ? value.slice(WINDOWS_VOICE_PREFIX.length) : ''
}

export function combineTtsVoices(browser: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>[], windows: { name: string; lang: string }[]): TtsVoiceOption[] {
  return [
    ...windows.filter(v => /^en(?:-|_)/i.test(v.lang)).map(v => ({ ...v, value: WINDOWS_VOICE_PREFIX + v.name, localService: true })),
    ...browser.filter(v => /^en(?:-|_)/i.test(v.lang)).map(v => ({ ...v, name: v.name, lang: v.lang, localService: v.localService, value: v.name })),
  ].sort((a, b) => Number(b.localService) - Number(a.localService))
}
