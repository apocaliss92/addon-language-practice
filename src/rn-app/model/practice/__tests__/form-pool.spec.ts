import { describe, expect, it } from 'vitest'
import { ExerciseSchema, type LessonItem, type LevelContent } from '../../../../shared/content-schema.js'
import { emptyProgress, recordAnswer, setLevel, type Progress } from '../../../../shared/progress.js'
import { courseLevel, levelWith, says } from '../../../../shared/sentences/__tests__/course.js'
import { judgeText } from '../../../../shared/answer-check.js'
import { lessonFactsOf, mistakesOf, topicsOf } from '../../review/errors.js'
import { exerciseTurns, modeStates } from '../../review/training.js'
import { DAY, NOON, ZONE, withCards } from '../../today/__tests__/world.js'
import { markerText } from '../../../../shared/markers.js'
import { answerSpeechOf } from '../../voice/listen-text.js'
import { formPool, formsReady, grammarLessons } from '../form-pool.js'
import { metOnly } from '../sentence-pool.js'

const PAIR = 'it-de'
const base = { level: 'A1' as const, examples: [says('Ein Beispiel.')] }
const KOMMEN: LessonItem = { ...base, id: 'kommen', kind: 'word', pos: 'verb', term: 'kommen', meaning: 'venire', auxiliary: 'ist', participle: 'gekommen', preterite: 'kam' }
const HUND: LessonItem = { ...base, id: 'hund', kind: 'word', pos: 'noun', term: 'Hund', gender: 'masculine', plural: 'Hunde', meaning: 'cane' }
const KATZE: LessonItem = { ...base, id: 'katze', kind: 'word', pos: 'noun', term: 'Katze', gender: 'feminine', plural: 'Katzen', meaning: 'gatto' }

/** A level whose one lesson teaches the plural. */
function plurals(): LevelContent {
  const level = levelWith([KOMMEN, HUND, KATZE])
  return { ...level, units: level.units.map((u) => ({ ...u, lessons: u.lessons.map((l) => ({ ...l, grammarTag: 'noun-plurals' })) })) }
}
const modules = [plurals()]
const pool = formPool(modules)
const LATER = (): Date => new Date('2030-04-01T08:00:00Z')
const met = withCards(emptyProgress(PAIR, NOON), ['kommen', 'hund'], LATER)
const readyFor = (progress: Progress): readonly string[] => formsReady(metOnly(pool, progress), grammarLessons(modules), progress).map((p) => p.exercise.id)
const label = (g: string): string => g

describe('a form as an exercise', () => {
  const plural = pool.find((p) => p.exercise.id === 'form-hund-plural')?.exercise
  if (plural === undefined) throw new Error('no plural')

  it('is a valid typed exercise, read aloud with the article alone', () => {
    expect(pool.every((p) => ExerciseSchema.safeParse(p.exercise).success)).toBe(true)
    expect(plural).toMatchObject({ type: 'fill', items: ['hund'], prompt: 'der Hund, die ___', answers: ['Hunde'], gloss: 'Plurale: cane' })
    expect(answerSpeechOf(plural, 'de', () => undefined)).toBe('die Hunde')
  })

  it('takes another stored form for a wrong answer, not for a typo', () => {
    const perfect = formPool([levelWith([{ ...KOMMEN, id: 'finden', term: 'finden', auxiliary: 'hat', participle: 'gefunden', preterite: 'fand', present: { du: 'findest' } }])]).find((p) => p.exercise.id.endsWith('perfect'))?.exercise
    if (perfect?.type !== 'fill') throw new Error('not a typed one')
    expect(judgeText('ist gefunden', perfect.answers, { language: 'de', others: perfect.others }).verdict).toBe('wrong')
    expect(judgeText('hat gefunden', perfect.answers, { language: 'de', others: perfect.others }).verdict).toBe('right')
  })

  it('every id of the course fits a day marker', () => {
    expect(formPool([courseLevel('b1')]).every((p) => markerText({ kind: 'right', id: p.exercise.id, run: 99 }) !== null)).toBe(true)
  })
})

describe('what is asked', () => {
  it('only words met, and only the kinds of form that were taught', () => {
    expect(readyFor(met)).toEqual([])
    const done = recordAnswer(met, 'x', 'right', null, NOON, ZONE)
    const lesson: Progress = { ...done, completed: { lezione: { best: 1, at: NOON.toISOString(), finished: true, run: 0, outcomes: {} } } }
    expect(readyFor(lesson)).toEqual(['form-hund-plural'])
  })

  it('every kind below the level of the learner, also when its lesson was never done', () => {
    expect(readyFor(setLevel(met, 'A2', NOON))).toEqual(['form-kommen-perfect', 'form-hund-plural'])
    expect(readyFor(setLevel(met, 'B1', NOON))).toEqual(['form-kommen-perfect', 'form-kommen-preterite', 'form-hund-plural'])
  })

  it('knows the lesson of every kind in the published course', () => {
    const lessons = grammarLessons([courseLevel('a1'), courseLevel('a2')])
    for (const tag of ['stem-change-e-i', 'perfect-sein', 'preterite-mixed', 'noun-plurals', 'comparative-irregular']) expect(lessons.get(tag), tag).toBeDefined()
  })
})

describe('forms in free training and in the mistakes', () => {
  const own = metOnly(pool, met)

  it('are a mode of their own, which Writing does not hold', () => {
    expect(exerciseTurns('forms', own, met, DAY, PAIR)).toHaveLength(3)
    expect(exerciseTurns('writing', own, met, DAY, PAIR)).toEqual([])
    const ready = { speak: 'ready', listen: 'ready' } as const
    expect(modeStates(ready, 'it-de').map((m) => m.id)).toContain('forms')
    expect(modeStates(ready, 'en-it').map((m) => m.id)).not.toContain('forms')
  })

  it('a wrong one comes first the next time, and is under its own topic', () => {
    const wrong = recordAnswer(met, 'form-kommen-perfect', 'wrong', 'hat gekommen', NOON, ZONE)
    expect(exerciseTurns('forms', own, wrong, DAY, PAIR)[0]?.id).toBe('form-kommen-perfect')
    const { rows } = mistakesOf(wrong, own, DAY, { speak: 'ready', listen: 'ready' }, label)
    const names = { articles: 'a', meaning: 'm', spelling: 's', sentences: 'p', forms: 'Le forme', other: 'o' }
    const topics = topicsOf(rows, { lessons: lessonFactsOf(modules), spine: new Map(), names })
    expect(topics.grammar.map((topic) => [topic.name, topic.rows[0]?.line, topic.rows[0]?.wrong, topic.rule])).toEqual([['Le forme', 'er/sie/es ist gekommen', 'hat gekommen', null]])
  })
})
