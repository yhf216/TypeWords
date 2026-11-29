import type { Word } from '../types/types'

/** Add dictionary content without changing the study word's ID or custom text. */
export function mergeWordDetails(word: Word, detail: Word | null): Word {
  if (!detail || word.word.trim().toLowerCase() !== detail.word.trim().toLowerCase()) return word
  const merged = { ...detail, ...word, definition: word.definition || detail.definition }
  for (const field of ['sentences', 'phrases', 'synos', 'etymology'] as const) {
    if (!word[field]?.length) merged[field] = detail[field] ?? []
  }
  if (!word.relWords?.rels?.length) merged.relWords = detail.relWords ?? word.relWords
  if (!word.phonetic0) merged.phonetic0 = detail.phonetic0
  if (!word.phonetic1) merged.phonetic1 = detail.phonetic1
  if (!word.trans?.length || (!word.custom && word.trans.every(item => !item.pos) && detail.trans?.some(item => item.pos))) {
    merged.trans = detail.trans
  }
  return merged
}
