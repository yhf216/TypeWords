import { ONLINE_VOICES } from '../../shared/online-voices'
import { onlineSpeechAvailable } from '../utils/online-speech'

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, max-age=60')
  return { available: await onlineSpeechAvailable(), voices: ONLINE_VOICES }
})
