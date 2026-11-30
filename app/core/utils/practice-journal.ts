/** A synchronous local checkpoint survives a renderer closing before IndexedDB commits. */
export const PRACTICE_WORD_JOURNAL_KEY = 'PracticeSaveWord:pending'
export type PracticeJournal = { version: number; val: any; updated_at: string }
let lastTime = 0

export function readPracticeJournal(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): PracticeJournal | null {
  try {
    const data = JSON.parse(storage?.getItem(PRACTICE_WORD_JOURNAL_KEY) ?? 'null')
    return data && Number.isInteger(data.version) && 'val' in data && Number.isFinite(Date.parse(data.updated_at)) ? data : null
  } catch { return null }
}

export function stagePracticeJournal(val: unknown, version: number, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  lastTime = Math.max(Date.now(), lastTime + 1)
  const serialized = JSON.stringify({ val, version, updated_at: new Date(lastTime).toISOString() })
  storage?.setItem(PRACTICE_WORD_JOURNAL_KEY, serialized)
  return { serialized, payload: JSON.parse(serialized) as PracticeJournal }
}

export function acknowledgePracticeJournal(serialized: string, storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = globalThis.localStorage) {
  if (storage?.getItem(PRACTICE_WORD_JOURNAL_KEY) === serialized) storage.removeItem(PRACTICE_WORD_JOURNAL_KEY)
}

export function createSerialWriteQueue() {
  let tail = Promise.resolve()
  return (write: () => Promise<void>) => {
    const task = tail.catch(() => {}).then(write)
    tail = task
    return task
  }
}
