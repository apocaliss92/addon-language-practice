/** The Italian article a percentage takes: «il 50%», «l'8%», «lo 0%». */
export type PercentArticle = 'il' | 'l' | 'lo'

/**
 * The article before a whole percentage from 0 to 100, by how the number is said: «lo» before zero,
 * «l'» before a vowel (uno, otto, undici, ottanta to ottantanove), «il» before every other.
 */
export function percentArticle(n: number): PercentArticle {
  if (n === 0) return 'lo'
  if (n === 1 || n === 8 || n === 11 || (n >= 80 && n < 90)) return 'l'
  return 'il'
}

const KNOWN_KEYS: Readonly<Record<PercentArticle, string>> = { il: 'stories.known', l: 'stories.knownVowel', lo: 'stories.knownZero' }

/** The sentence "you know n% of the words" written with that article. A language without the difference repeats one sentence. */
export const knownKeyOf = (article: PercentArticle): string => KNOWN_KEYS[article]
