/**
 * Answer checking, pure. A typed answer is compared leniently: case, accents, punctuation and
 * repeated spaces are never graded (a learner who has no accented keyboard is not wrong), word
 * order and the words themselves are.
 */

/** Lower-case, accents removed, every non-letter/digit run turned into one space. */
export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** A typed answer (fill-in, translation, dictation) against the accepted ones. */
export function checkText(input: string, accepted: readonly string[]): boolean {
  const given = normalizeAnswer(input)
  if (given === '') return false
  return accepted.some((answer) => normalizeAnswer(answer) === given)
}

/** A multiple-choice pick against the index of the right option; no pick is wrong. */
export function checkChoice(picked: number | null, answer: number): boolean {
  return picked !== null && picked === answer
}

/** The built word order against the target order (every word must be placed). */
export function checkReorder(built: readonly string[], target: readonly string[]): boolean {
  if (built.length === 0 || built.length !== target.length) return false
  return built.every((word, i) => normalizeAnswer(word) === normalizeAnswer(target[i] ?? ''))
}
