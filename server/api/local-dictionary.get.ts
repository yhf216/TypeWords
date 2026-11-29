import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { normalizeDictionaryKey, dictionaryBucket } from '../../shared/local-dictionary'

const shards = new Map<string, Promise<Record<string, any>>>()

async function getShard(bucket: string) {
  if (shards.has(bucket)) {
    const value = shards.get(bucket)!
    shards.delete(bucket)
    shards.set(bucket, value)
    return value
  }
  const loading = (async () => {
    for (const directory of ['.output/public/dictionary', 'public/dictionary']) {
      try { return JSON.parse(await readFile(resolve(process.cwd(), directory, `${bucket}.json`), 'utf8')) } catch (error: any) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    throw createError({ statusCode: 503, statusMessage: 'The local dictionary has not been installed' })
  })()
  shards.set(bucket, loading)
  if (shards.size > 12) shards.delete(shards.keys().next().value!)
  try { return await loading } catch (error) { shards.delete(bucket); throw error }
}

export default defineEventHandler(async event => {
  const word = normalizeDictionaryKey(String(getQuery(event).word ?? ''))
  if (!word || word.length > 200) throw createError({ statusCode: 400, statusMessage: 'A word of at most 200 characters is required' })
  const shard = await getShard(dictionaryBucket(word))
  const data = Object.hasOwn(shard, word) ? shard[word] : null
  setHeader(event, 'Cache-Control', 'no-cache')
  return { success: true, code: 200, data, msg: data ? '' : '本地词库未收录' }
})
