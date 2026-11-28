// Convert the pinned Qwerty Learner IELTS data into TypeWords' Word schema.
// Usage: node scripts/import-ielts.mjs [path/to/IELTS_3_T.qwerty.json]
// Without a local source path, the pinned source is downloaded and verified.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = JSON.parse(await readFile(resolve(root, 'scripts/ielts-source.json'), 'utf8'))
let bytes
if (process.argv[2]) {
  bytes = await readFile(resolve(process.argv[2]))
} else {
  const response = await fetch(source.url)
  if (!response.ok) throw new Error(`Source download failed: HTTP ${response.status}`)
  bytes = Buffer.from(await response.arrayBuffer())
}
if (createHash('sha256').update(bytes).digest('hex') !== source.sha256) {
  throw new Error('Source checksum mismatch; the vocabulary has not been changed.')
}
const entries = JSON.parse(bytes.toString('utf8'))
if (!Array.isArray(entries) || entries.length !== source.count) throw new Error('Unexpected source word count')
const seen = new Set()
const words = entries.map(entry => {
  const word = entry.name?.trim()
  if (!word || seen.has(word.toLowerCase())) throw new Error(`Missing or duplicate word: ${word}`)
  seen.add(word.toLowerCase())
  if (!Array.isArray(entry.trans) || !entry.trans.length || entry.trans.some(text => typeof text !== 'string' || !text.trim())) {
    throw new Error(`Missing Chinese translation: ${word}`)
  }
  if (typeof entry.ukphone !== 'string' || typeof entry.usphone !== 'string') {
    throw new Error(`Invalid phonetics: ${word}`)
  }
  return {
    id: `ielts-${createHash('sha256').update(word.toLowerCase()).digest('hex').slice(0, 16)}`,
    word,
    phonetic0: entry.ukphone,
    phonetic1: entry.usphone,
    trans: entry.trans.map(cn => ({ pos: '', cn })),
    sentences: [],
    phrases: [],
    synos: [],
    relWords: { root: word, rels: [] },
    etymology: [],
  }
})
if (new Set(words.map(word => word.id)).size !== words.length) throw new Error('Duplicate word identifiers')
await writeFile(resolve(root, source.output), `[\n${words.map(word => JSON.stringify(word)).join(',\n')}\n]\n`, 'utf8')
console.log(`Converted ${words.length} unique IELTS words to ${source.output}`)
