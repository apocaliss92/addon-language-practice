import { describe, expect, it } from 'vitest'
import type { LevelContent } from '../../../../shared/content-schema.js'
import { profileOf } from '../../../../shared/languages/index.js'
import { choice, dictation, gender, listening, match } from '../../__tests__/make.js'
import { articleNamesOf, estimateMinutes, lessonFactsOf, mistakeTurns, mistakesOf, topicLineOf, topicsOf, type TopicContext } from '../errors.js'
import { markExercise, recordAnswer, type Progress } from '../../../../shared/progress.js'
import { DAY, answered, done, extraExercise } from '../../today/__tests__/world.js'
import type { PoolExercise } from '../../today/pool.js'
import type { VoiceStatus } from '../../voice/status.js'

const label = (g: string): string => g
const dative = { ...choice('c-1', 'Ich fahre mit ___ Zug.', ['der', 'dem'], 1), grammarTag: 'mit-dative' }
const pool: readonly PoolExercise[] = [
  extraExercise(dative),
  extraExercise(choice('c-2', 'Wir warten auf ___ Bus.', ['den', 'dem'], 0)),
  { ...extraExercise(choice('c-3', 'Das ___ Brot.', ['der', 'das'], 1)), lessonId: 'lesson-2' },
  extraExercise(listening('l-1', 'hallo', ['a', 'b'], 0)),
]
const CAN: VoiceStatus = { speak: 'unsupported', listen: 'unsupported' }
const ABLE: VoiceStatus = { speak: 'ready', listen: 'ready' }

describe('the mistakes of the learner', () => {
  const progress = answered({ 'c-1': 'wrong', 'c-2': 'right', 'l-1': 'wrong' })

  it('are the exercises whose last answer is wrong, each with the right form and its reason', () => {
    const { rows } = mistakesOf(progress, pool, DAY, CAN, label)
    expect(rows.map((r) => [r.id, r.line, r.explanation])).toEqual([['c-1', 'Ich fahre mit dem Zug.', 'Because.']])
  })

  it('a mistake answered right today is already off the list, by the same rule the review uses', () => {
    const fixed = recordAnswer(recordAnswer(progress, 'c-1', 'right', null, new Date('2030-03-10T10:00:00Z'), 'UTC'), 'c-1', 'right', null, new Date('2030-03-10T10:01:00Z'), 'UTC')
    expect(mistakesOf(fixed, pool, DAY, CAN, label).rows).toEqual([])
    const fixedInReview = done({ ...progress, mistakes: {} }, DAY, [{ kind: 'right', id: 'c-1', run: 0 }])
    expect(mistakesOf(fixedInReview, pool, DAY, CAN, label).rows).toEqual([])
  })

  it('a mistake in an exercise this phone cannot run is counted apart, never listed and never lost', () => {
    const { rows, blocked } = mistakesOf(progress, pool, DAY, CAN, label)
    expect(rows.map((r) => r.id)).not.toContain('l-1')
    expect(blocked).toBe(1)
    expect(mistakesOf(progress, pool, DAY, ABLE, label).blocked).toBe(0)
  })

  it('an exercise never answered is not a mistake', () => {
    expect(mistakesOf(answered({}), pool, DAY, CAN, label).rows).toEqual([])
  })
})

describe('how long a training of mistakes takes', () => {
  it('about 25 seconds each, at least a minute', () => {
    expect([1, 2, 9, 20].map(estimateMinutes)).toEqual([1, 1, 4, 8])
  })
})

const lesson = (id: string, grammar: string, grammarTag: string | null, rule: string): LevelContent['units'][number]['lessons'][number] => ({
  id,
  title: id,
  canDo: 'c',
  topic: 'public',
  grammar,
  ...(grammarTag === null ? {} : { grammarTag }),
  intro: { text: rule, examples: [{ text: 'Ich fahre mit dem Bus.', translation: 'Vado in autobus.' }, { text: 'Er kommt aus dem Haus.', translation: 'Esce di casa.' }] },
  items: [],
  exercises: [],
})
const modules: readonly LevelContent[] = [
  {
    id: 'm',
    from: 'it',
    to: 'de',
    level: 'A1',
    title: 'A1',
    version: '1.0.0',
    units: [{ schemaVersion: 2, pair: 'it-de', level: 'A1', id: 'u', title: 'In viaggio', lessons: [lesson('lesson-1', 'mit + dativo (testo)', 'mit-dative', 'mit vuole il dativo'), lesson('lesson-2', 'weil (testo)', 'weil', 'weil manda il verbo in fondo'), lesson('lesson-3', 'senza punto', null, 'regola libera')] }],
  },
]
const context: TopicContext = {
  lessons: lessonFactsOf(modules),
  spine: new Map([['mit-dative', 'mit, zu, aus + dativo'], ['weil', 'Perché: weil, denn']]),
  names: { articles: `Articoli: ${articleNamesOf(profileOf('de'))}`, meaning: 'Cosa significano le parole', spelling: 'Come si scrive', sentences: 'Verbi con la preposizione', forms: 'Le forme delle parole', other: 'Altri errori' },
}

const AT = (minute: number): Date => new Date(`2030-03-01T10:${String(minute).padStart(2, '0')}:00Z`)
/** A world of mistakes: each [exercise, lesson, minute of the wrong answer]. */
function world(entries: readonly (readonly [PoolExercise['exercise'], string, number])[]): { readonly pool: readonly PoolExercise[]; readonly progress: Progress } {
  const items = entries.map(([exercise, lessonId]): PoolExercise => ({ exercise, lessonId, level: 'A1' }))
  let progress = answered({})
  for (const [exercise, lessonId, minute] of entries) progress = markExercise(progress, lessonId, exercise.id, 'wrong', AT(minute), 'UTC', [exercise.id])
  return { pool: items, progress }
}
const topicsFor = (w: ReturnType<typeof world>, voice: VoiceStatus = ABLE, ctx: TopicContext = context) => topicsOf(mistakesOf(w.progress, w.pool, DAY, voice, label).rows, ctx)
const tagged = (id: string, grammarTag: string | null) => ({ ...choice(id, `Satz ${id} ___`, ['x', 'y'], 0), ...(grammarTag === null ? {} : { grammarTag }) })

describe('the mistakes by topic', () => {
  it('counts the mistakes of each topic and puts the topic with the most first', () => {
    const w = world([[tagged('a', null), 'lesson-2', 1], [tagged('b', null), 'lesson-1', 2], [tagged('c', null), 'lesson-1', 3], [tagged('d', null), 'lesson-1', 4]])
    const { grammar } = topicsFor(w)
    expect(grammar.map((g) => [g.name, g.rows.length])).toEqual([['mit, zu, aus + dativo', 3], ['Perché: weil, denn', 1]])
  })

  it('keeps the order of the content between topics with the same count', () => {
    const w = world([[tagged('a', null), 'lesson-2', 1], [tagged('b', null), 'lesson-1', 2]])
    expect(topicsFor(w).grammar.map((g) => g.key)).toEqual(['g:weil', 'g:mit-dative'])
  })

  it('takes the exercise\'s own grammar tag before the one of its lesson', () => {
    const w = world([[tagged('a', 'weil'), 'lesson-1', 1]])
    expect(topicsFor(w).grammar.map((g) => g.key)).toEqual(['g:weil'])
  })

  it('shows the latest mistake of a topic first, and under its name', () => {
    const w = world([[tagged('a', null), 'lesson-1', 5], [tagged('b', null), 'lesson-1', 30], [tagged('c', null), 'lesson-1', 12]])
    const [topic] = topicsFor(w).grammar
    expect(topic?.rows.map((r) => r.id)).toEqual(['b', 'c', 'a'])
    expect(topic?.latest.id).toBe('b')
  })

  it('puts the words in their own section: articles, matching, dictation', () => {
    const w = world([[gender('g-1', 'Fahrrad', 'neuter'), 'lesson-1', 1], [gender('g-2', 'Zug', 'masculine'), 'lesson-1', 2], [match('m-1', [['a', 'b'], ['c', 'd'], ['e', 'f']]), 'lesson-1', 3], [dictation('d-1', 'Freundschaft', ['Freundschaft']), 'lesson-1', 4]])
    const sections = topicsFor(w)
    expect(sections.grammar).toEqual([])
    expect(sections.words.map((t) => [t.name, t.rows.length])).toEqual([['Articoli: der, die, das', 2], ['Cosa significano le parole', 1], ['Come si scrive', 1]])
  })

  it('gives a grammar topic the rule of the lesson that teaches it, and the others none', () => {
    const w = world([[tagged('a', 'weil'), 'lesson-1', 1], [gender('g-1', 'Fahrrad', 'neuter'), 'lesson-1', 2]])
    const { grammar, words } = topicsFor(w)
    expect(grammar[0]?.rule?.text).toBe('weil manda il verbo in fondo')
    expect(grammar[0]?.rule?.examples.map((e) => e.text)).toEqual(['Ich fahre mit dem Bus.', 'Er kommt aus dem Haus.'])
    expect(words[0]?.rule).toBeNull()
  })

  it('names a topic by the lesson\'s own written point when the spine is missing, and never loses a mistake with no topic', () => {
    const w = world([[tagged('a', null), 'lesson-1', 1], [tagged('b', null), 'lesson-3', 2], [tagged('c', null), 'lesson-9', 3]])
    const { grammar } = topicsFor(w, ABLE, { ...context, spine: new Map() })
    expect(grammar.map((g) => g.name).sort()).toEqual(['Altri errori', 'mit + dativo (testo)', 'senza punto'].sort())
    expect(grammar.flatMap((g) => g.rows.map((r) => r.id)).sort()).toEqual(['a', 'b', 'c'])
    expect(grammar.find((g) => g.key === 'other')?.rule).toBeNull()
  })

  it('a mistake whose lesson is not on the phone is in the fallback group, and a tag the spine lacks keeps the tag as its name', () => {
    const w = world([[tagged('a', null), 'lesson-9', 1], [tagged('b', 'unknown-tag'), 'lesson-9', 2]])
    const { grammar } = topicsFor(w)
    expect(grammar.map((g) => g.name).sort()).toEqual(['Altri errori', 'unknown-tag'])
  })

  it('counts every mistake once: the topics hold exactly the mistakes listed', () => {
    const w = world([[tagged('a', null), 'lesson-1', 1], [gender('g-1', 'Fahrrad', 'neuter'), 'lesson-1', 2], [tagged('b', null), 'lesson-2', 3]])
    const rows = mistakesOf(w.progress, w.pool, DAY, ABLE, label).rows
    const sections = topicsOf(rows, context)
    expect([...sections.grammar, ...sections.words].reduce((n, t) => n + t.rows.length, 0)).toBe(rows.length)
  })
})

describe('training the mistakes', () => {
  const w = world([[tagged('a', null), 'lesson-1', 1], [tagged('b', null), 'lesson-2', 2], [tagged('c', null), 'lesson-1', 3]])
  const rows = mistakesOf(w.progress, w.pool, DAY, ABLE, label).rows

  it('asks all of them, each as a free turn, in the order of the list', () => {
    expect(mistakeTurns(rows)).toEqual([{ kind: 'exercise', id: 'a', group: 'free', again: false }, { kind: 'exercise', id: 'b', group: 'free', again: false }, { kind: 'exercise', id: 'c', group: 'free', again: false }])
  })

  it('trains only the topic asked, not the others', () => {
    const topic = topicsOf(rows, context).grammar.find((g) => g.key === 'g:mit-dative')
    expect(mistakeTurns(topic?.rows ?? []).map((t) => (t.kind === 'exercise' ? t.id : ''))).toEqual(['c', 'a'])
  })
})

describe('the line under the name of a topic', () => {
  it('reads an article exercise as the word with its article, and the others as the right form', () => {
    const w = world([[gender('g-1', 'Fahrrad', 'neuter'), 'lesson-1', 1], [tagged('a', null), 'lesson-1', 2]])
    const rows = mistakesOf(w.progress, w.pool, DAY, ABLE, label).rows
    expect(rows.map((r) => topicLineOf(r, profileOf('de')))).toEqual(['das Fahrrad', 'Satz a x'])
  })
})

describe('the articles of a language', () => {
  it('come from its profile', () => {
    expect(articleNamesOf(profileOf('de'))).toBe('der, die, das')
    expect(articleNamesOf(profileOf('it'))).toBe('il, la')
    expect(articleNamesOf(profileOf('en'))).toBe('')
  })
})

