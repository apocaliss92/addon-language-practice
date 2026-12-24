import { describe, expect, it } from 'vitest'
import { ExerciseSchema } from '../../../../shared/content-schema.js'
import { recordAnswer, emptyProgress } from '../../../../shared/progress.js'
import { says, courseLevel, levelWith, verb } from '../../../../shared/sentences/__tests__/course.js'
import { exerciseTurns, modeStates } from '../../review/training.js'
import { mistakesOf, topicsOf, lessonFactsOf } from '../../review/errors.js'
import { reviewLine } from '../../review-line.js'
import { activitiesOf, activityOf, toggled } from '../../today/activities.js'
import { buildPlan } from '../../today/plan.js'
import { markerText } from '../../../../shared/markers.js'
import { DAY, NOON, ZONE, withCards } from '../../today/__tests__/world.js'
import { answerSpeechOf } from '../../voice/listen-text.js'
import { metOnly, sentencePool } from '../sentence-pool.js'

const PAIR = 'it-de'
const warten = verb('warten', 'warten', 'auf', 'accusative', [says('Ich warte auf den Bus.', 'Aspetto l’autobus.')])
const denken = verb('denken', 'denken', 'an', 'accusative', [says('Ich denke an dich.', 'Penso a te.')])
const modules = [levelWith([warten, denken])]
const pool = sentencePool(modules)
const LATER = (): Date => new Date('2030-04-01T08:00:00Z')
const met = withCards(emptyProgress(PAIR, NOON), ['warten'], LATER)
const label = (g: string): string => g
const ready = { speak: 'ready', listen: 'ready' } as const
const planFor = (activities: Parameters<typeof buildPlan>[0]['activities'], progress = met) => buildPlan({ progress, pool: metOnly(pool, progress), cardIds: new Set(), day: DAY, zone: ZONE, minutes: 10, activities })
const idsOf = (plan: ReturnType<typeof buildPlan>): readonly string[] => plan.groups.flatMap((g) => g.entries.map((e) => e.id))

describe('a sentence card as an exercise', () => {
  const [entry] = pool
  const exercise = entry?.exercise

  it('is a valid exercise of its own activity, with the translation under the sentence and not in it', () => {
    expect(ExerciseSchema.safeParse(exercise).success).toBe(true)
    expect(exercise).toMatchObject({ type: 'choice', activity: 'sentences', items: ['warten'], prompt: 'Ich warte ___ den Bus.', gloss: 'Aspetto l’autobus.' })
    if (exercise === undefined) throw new Error('no exercise')
    expect(activityOf(exercise)).toBe('sentences')
    expect(exercise.type === 'choice' ? exercise.options[exercise.answer] : null).toBe('auf')
  })

  it('reads the whole sentence after the answer, and is remembered with the word in its place', () => {
    if (exercise === undefined) throw new Error('no exercise')
    expect(answerSpeechOf(exercise, 'de', () => undefined)).toBe('Ich warte auf den Bus.')
    expect(reviewLine(exercise, label)).toBe('Ich warte auf den Bus.')
  })

  it('every id of the course fits a day marker', () => {
    const ids = sentencePool([courseLevel('b1')]).map((p) => p.exercise.id)
    expect(ids.length).toBeGreaterThan(20)
    expect(ids.every((id) => markerText({ kind: 'right', id, run: 99 }) !== null)).toBe(true)
  })
})

describe('sentences in the daily review', () => {
  it('are asked only for the words already met', () => {
    expect(pool).toHaveLength(2)
    expect(idsOf(planFor(['sentences']))).toEqual([pool[0]?.exercise.id])
    expect(idsOf(planFor(['sentences'], emptyProgress(PAIR, NOON)))).toEqual([])
  })

  it('are left out when the learner turned them off', () => {
    expect(idsOf(planFor(['cards', 'writing']))).toEqual([])
  })

  it('exist only for a pair that has them, and cannot be the only one left where it has none', () => {
    expect(activitiesOf('it-de')).toContain('sentences')
    expect(activitiesOf('en-it')).not.toContain('sentences')
    expect(toggled(['cards', 'sentences'], 'cards', activitiesOf('en-it'))).toBeNull()
    expect(toggled(['cards', 'sentences'], 'cards', activitiesOf('it-de'))).toEqual(['sentences'])
  })
})

describe('sentences in free training and in the mistakes', () => {
  it('are a mode of their own, and writing does not hold them', () => {
    const own = metOnly(pool, met)
    expect(exerciseTurns('sentences', own, met, DAY, PAIR).map((t) => t.id)).toEqual([pool[0]?.exercise.id])
    expect(exerciseTurns('writing', own, met, DAY, PAIR)).toEqual([])
    expect(modeStates(ready, 'it-de').map((m) => m.id)).toEqual(['cards', 'listening', 'writing', 'speaking', 'sentences', 'forms'])
    expect(modeStates(ready, 'en-it').map((m) => m.id)).not.toContain('sentences')
  })

  it('a wrong one is under its own topic, not under the grammar point of the lesson', () => {
    const id = pool[0]?.exercise.id ?? ''
    const wrong = recordAnswer(met, id, 'wrong', 'an', NOON, ZONE)
    const names = { articles: 'a', meaning: 'm', spelling: 's', sentences: 'Verbi con la preposizione', forms: 'f', other: 'o' }
    const rows = mistakesOf(wrong, metOnly(pool, wrong), DAY, ready, label).rows
    const topics = topicsOf(rows, { lessons: lessonFactsOf(modules), spine: new Map(), names })
    expect(topics.grammar.map((t) => [t.name, t.rows[0]?.line, t.rows[0]?.wrong, t.rule])).toEqual([['Verbi con la preposizione', 'Ich warte auf den Bus.', 'an', null]])
  })
})
