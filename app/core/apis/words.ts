import http from '../utils/http.ts'
import type { Word } from '../types'
import { getDefaultWord } from '../types/func'
import { withAppBaseURL } from '../utils/base-url'
import { AppEnv } from '../config/env'

export async function queryWord(params?: { word: string }) {
  try {
    const response = await fetch(withAppBaseURL(`/api/local-dictionary?word=${encodeURIComponent(params?.word ?? '')}`), { signal: AbortSignal.timeout(5000) })
    if (response.ok) {
      const result = await response.json()
      if (result.data) return { ...result, data: getDefaultWord(result.data) }
      if (!AppEnv.IS_OFFICIAL) return result
    }
  } catch {}
  if (AppEnv.IS_OFFICIAL) return http<Word>('public.word/query', null, params, 'get')
  return { success: false, data: null, code: 503, msg: '本地词库暂时不可用，请稍后重试' }
}
