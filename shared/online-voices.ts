/** Curated English voices verified against Edge's voice catalog. No network request on import. */
export const ONLINE_VOICES = [
  { name: 'Sonia', shortName: 'en-GB-SoniaNeural', lang: 'en-GB', gender: 'Female' },
  { name: 'Ryan', shortName: 'en-GB-RyanNeural', lang: 'en-GB', gender: 'Male' },
  { name: 'Libby', shortName: 'en-GB-LibbyNeural', lang: 'en-GB', gender: 'Female' },
  { name: 'Thomas', shortName: 'en-GB-ThomasNeural', lang: 'en-GB', gender: 'Male' },
  { name: 'Jenny', shortName: 'en-US-JennyNeural', lang: 'en-US', gender: 'Female' },
  { name: 'Guy', shortName: 'en-US-GuyNeural', lang: 'en-US', gender: 'Male' },
  { name: 'Aria', shortName: 'en-US-AriaNeural', lang: 'en-US', gender: 'Female' },
  { name: 'Ava', shortName: 'en-US-AvaNeural', lang: 'en-US', gender: 'Female' },
  { name: 'Andrew', shortName: 'en-US-AndrewNeural', lang: 'en-US', gender: 'Male' },
  { name: 'Natasha', shortName: 'en-AU-NatashaNeural', lang: 'en-AU', gender: 'Female' },
  { name: 'William', shortName: 'en-AU-WilliamMultilingualNeural', lang: 'en-AU', gender: 'Male' },
  { name: 'Clara', shortName: 'en-CA-ClaraNeural', lang: 'en-CA', gender: 'Female' },
  { name: 'Liam', shortName: 'en-CA-LiamNeural', lang: 'en-CA', gender: 'Male' },
] as const

export type OnlineVoice = (typeof ONLINE_VOICES)[number]
export const EDGE_VOICE_PREFIX = 'edge:'

export function getOnlineVoice(value = '') {
  if (!value.startsWith(EDGE_VOICE_PREFIX)) return undefined
  return ONLINE_VOICES.find(voice => voice.shortName === value.slice(EDGE_VOICE_PREFIX.length))
}

export function resolveOnlineVoice(value = '', enabled = false, lang = 'en-US') {
  if (!enabled) return undefined
  if (value) return getOnlineVoice(value)
  return getOnlineVoice(EDGE_VOICE_PREFIX + (lang === 'en-GB' ? 'en-GB-SoniaNeural' : 'en-US-JennyNeural'))
}
