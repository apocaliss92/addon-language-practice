import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ExerciseSchema, LanguageSchema, typedAnswers, type Exercise, type Language } from '../../../shared/content-schema.js'
import { SPACE_TILE, letterTilesOf, usedTiles } from '../answer-letters.js'
import { checkAnswer } from '../check-answer.js'

/**
 * Every typed exercise the courses ship, against the judge the player uses: an answer spelled with its own
 * tiles and nothing else must be right. A mark the check reads as a word break (the apostrophe of «Dov'è»)
 * with no tile made the tiles spell a wrong answer.
 */
const ROOT = fileURLToPath(new URL('../../../../content', import.meta.url))

interface Found {
  readonly exercise: Exercise
  readonly language: Language
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value)

function typedIn(value: unknown, language: Language): readonly Found[] {
  if (Array.isArray(value)) return value.flatMap((entry: unknown) => typedIn(entry, language))
  if (!isRecord(value)) return []
  if (typeof value['type'] === 'string' && Array.isArray(value['answers'])) return [{ exercise: ExerciseSchema.parse(value), language }]
  return Object.values(value).flatMap((entry) => typedIn(entry, language))
}

function filesIn(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesIn(path) : name.endsWith('.json') ? [path] : []
  })
}

/** The language the learner writes: the second half of the pair's folder (`it-de` → `de`). */
const found: readonly Found[] = readdirSync(ROOT)
  .filter((pair) => statSync(join(ROOT, pair)).isDirectory())
  .flatMap((pair) => {
    const language = LanguageSchema.parse(pair.split('-')[1])
    return filesIn(join(ROOT, pair)).flatMap((file) => typedIn(JSON.parse(readFileSync(file, 'utf8')), language))
  })

/** What the tiles write when each is tapped once, in the order of the answer: its words, the marks around them dropped. */
const spelled = (answer: string): string =>
  answer
    .normalize('NFC')
    .split(/\s+/u)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '')
    .join(' ')

describe('the tiles of every typed exercise in the content', () => {
  const exact = found.flatMap(({ exercise, language }) => {
    const letters = letterTilesOf(exercise, language, 'seed')
    return letters?.kind === 'exact' ? [{ exercise, language, tiles: letters.tiles }] : []
  })

  it('cover both courses', () => {
    expect(found.length).toBeGreaterThan(800)
    expect(new Set(found.map((f) => f.language))).toEqual(new Set(['de', 'it']))
    expect(exact.length).toBeGreaterThan(400)
  })

  it('spell an answer the player judges right, using every tile once', () => {
    const failed = exact.flatMap(({ exercise, language, tiles }) => {
      const text = spelled(typedAnswers(exercise)?.[0] ?? '')
      const sameTiles = [...tiles].sort().join('') === Array.from(text, (letter) => (letter === ' ' ? SPACE_TILE : letter)).sort().join('')
      const allUsed = usedTiles(text, tiles).every((used) => used)
      const grade = checkAnswer(exercise, { kind: 'text', value: text }, language).grade
      return sameTiles && allUsed && grade === 'right' ? [] : [`${exercise.id}: «${text}» tiles=${sameTiles} used=${allUsed} grade=${grade}`]
    })
    expect(failed).toEqual([])
  })
})
