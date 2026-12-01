export interface PracticeTypingCheckpoint {
  word: string
  phaseKey: string
  input: string
  repeatCount: number
  wholeInputAttempt: boolean | null
  showWordResult: boolean
  judged?: boolean
}

export function matchesTypingCheckpoint(checkpoint: PracticeTypingCheckpoint | undefined, word: string, phaseKey: string) {
  return !!checkpoint && checkpoint.word === word && checkpoint.phaseKey === phaseKey &&
    typeof checkpoint.input === 'string' && checkpoint.input.length <= 10000 &&
    Number.isInteger(checkpoint.repeatCount) && checkpoint.repeatCount >= 0 &&
    [true, false, null].includes(checkpoint.wholeInputAttempt) && typeof checkpoint.showWordResult === 'boolean' &&
    (checkpoint.judged === undefined || typeof checkpoint.judged === 'boolean')
}
