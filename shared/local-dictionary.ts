export function normalizeDictionaryKey(raw: string): string {
  return raw.normalize('NFC').replaceAll('’', "'").trim().toLowerCase()
}

export function dictionaryBucket(normalized: string): string {
  let hash = 2166136261
  for (const char of normalized) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0
  return (hash & 255).toString(16).padStart(2, '0')
}
