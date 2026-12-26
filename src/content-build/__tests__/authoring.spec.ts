/** The authoring checks: each one is a mistake an independent reader had to correct by hand (planning#1396). */
import { describe, expect, it } from 'vitest'
import { sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { Exercise } from '../../shared/content/exercise.js'
import type { LessonItem } from '../../shared/content/item.js'
import type { UnitFile } from '../../shared/content/lesson.js'
import { answerKeysOf, describeKey } from '../answer-keys.js'
import { buildContent } from '../build.js'
import { build, codes, NOW, withExercise } from './helpers.js'
import { sampleTree } from '../../shared/content/__tests__/sample.js'

const findingsOf = (unit: UnitFile): readonly string[] => codes(build({ unit }).findings)

/** The sample unit with an exercise appended to its one lesson. */
function plus(exercise: Exercise): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('sample has a lesson')
  return { ...unit, lessons: [{ ...lesson, exercises: [...lesson.exercises, exercise] }] }
}

const base = { skill: 'writing', activity: 'writing', explanation: 'Spiegazione.' } as const

describe('the sample passes the authoring checks', () => {
  it('has none of their findings', () => {
    const found = findingsOf(sampleUnit())
    for (const code of ['item-unpractised', 'fill-hint-is-answer', 'item-not-in-exercise', 'reorder-tile-punctuation', 'listening-key-unrelated']) expect(found).not.toContain(code)
  })
})

describe('item-unpractised: every new item of a lesson is in an exercise', () => {
  it('names the item no exercise practises', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const dropped: UnitFile = { ...unit, lessons: [{ ...lesson, exercises: lesson.exercises.filter((e) => !e.items.includes('aufstehen')) }] }
    const out = build({ unit: dropped }).findings.filter((f) => f.code === 'item-unpractised')
    expect(out.map((f) => f.ids)).toEqual([['hund-und-katze', 'aufstehen']])
  })
})

describe('fill-hint-is-answer: the hint is a gloss, not the word', () => {
  const fill = (prompt: string, answers: string[], full: string): UnitFile =>
    plus({ ...base, id: 'hund-und-katze-hint', items: ['hund'], type: 'fill', prompt, answers, full })

  it('refuses a hint that is the answer', () => {
    expect(findingsOf(fill('Der ___ schläft. (Hund)', ['Hund'], 'Der Hund schläft.'))).toContain('fill-hint-is-answer')
    expect(findingsOf(fill('Der ___ schläft. (der Hund)', ['Hund'], 'Der Hund schläft.'))).toContain('fill-hint-is-answer')
  })

  it('accepts a hint in the known language', () => {
    expect(findingsOf(fill('Der ___ schläft. (cane)', ['Hund'], 'Der Hund schläft.'))).not.toContain('fill-hint-is-answer')
  })
})

describe('item-not-in-exercise: the items an exercise names occur in its text', () => {
  it('refuses an exercise that names an item its text never shows', () => {
    const unit = withExercise(0, (e) => ({ ...e, items: ['hund', 'aufstehen'] }))
    const out = build({ unit }).findings.filter((f) => f.code === 'item-not-in-exercise')
    expect(out.map((f) => f.ids)).toEqual([['hund-und-katze-hund-wahl', 'aufstehen']])
  })

  it('does not count a wrong option of a choice as the item practised', () => {
    const unit = withExercise(0, (e) => ({ ...e, items: ['hund', 'katze'] }))
    const out = build({ unit }).findings.filter((f) => f.code === 'item-not-in-exercise')
    expect(out.map((f) => f.ids)).toEqual([['hund-und-katze-hund-wahl', 'katze']])
  })

  it('knows a plural, a separable verb apart and an apostrophe', () => {
    const unit = plus({ ...base, id: 'hund-und-katze-forms', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'I cani si alzano.', answers: ['Die Hunde stehen auf'], full: 'Die Hunde stehen auf.' })
    expect(findingsOf(unit)).not.toContain('item-not-in-exercise')
  })

  it('knows the preterite of a separable verb written in one word at the end of a subordinate clause', () => {
    /** The sample, with the preterite "stand auf" stored on aufstehen. */
    const withPreterite = (unit: UnitFile): UnitFile => ({
      ...unit,
      lessons: unit.lessons.map((l) => ({ ...l, items: l.items.map((i) => (i.kind === 'word' && i.pos === 'verb' && i.id === 'aufstehen' ? { ...i, preterite: 'stand auf' } : i)) })),
    })
    const joined = plus({ ...base, id: 'hund-und-katze-joined', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'Quando il cane si alzò, era buio.', answers: ['Als der Hund aufstand, war es dunkel'], full: 'Als der Hund aufstand, war es dunkel.' })
    expect(findingsOf(withPreterite(joined))).not.toContain('item-not-in-exercise')
    const other = plus({ ...base, id: 'hund-und-katze-joined', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'Quando il cane capì, era buio.', answers: ['Als der Hund verstand, war es dunkel'], full: 'Als der Hund verstand, war es dunkel.' })
    expect(findingsOf(withPreterite(other))).toContain('item-not-in-exercise')
  })

  it('knows the infinitive of a separable verb with zu inside it', () => {
    const infix = plus({ ...base, id: 'hund-und-katze-zu', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'Il cane prova ad alzarsi.', answers: ['Der Hund versucht aufzustehen'], full: 'Der Hund versucht aufzustehen.' })
    expect(findingsOf(infix)).not.toContain('item-not-in-exercise')
    const other = plus({ ...base, id: 'hund-und-katze-zu', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'Il cane prova ad ascoltare.', answers: ['Der Hund versucht zuzuhören'], full: 'Der Hund versucht zuzuhören.' })
    expect(findingsOf(other)).toContain('item-not-in-exercise')
  })

  it('takes zu only after the prefix once the preterite of the verb names it', () => {
    const withPreterite = (unit: UnitFile): UnitFile => ({
      ...unit,
      lessons: unit.lessons.map((l) => ({ ...l, items: l.items.map((i) => (i.kind === 'word' && i.pos === 'verb' && i.id === 'aufstehen' ? { ...i, preterite: 'stand auf' } : i)) })),
    })
    const of = (word: string): UnitFile => plus({ ...base, id: 'hund-und-katze-zu', items: ['hund', 'aufstehen'], type: 'translate', prompt: 'Il cane prova ad alzarsi.', answers: [`Der Hund versucht ${word}`], full: `Der Hund versucht ${word}.` })
    expect(findingsOf(withPreterite(of('aufzustehen')))).not.toContain('item-not-in-exercise')
    expect(findingsOf(withPreterite(of('aufstzuehen')))).toContain('item-not-in-exercise')
  })

  it('knows the forms of reported speech whose stem is not the one of the infinitive, as they are written', () => {
    /** The sample, with one more verb among the items of its lesson. */
    const withVerb = (item: { id: string; term: string; preterite: string; separable?: boolean }, text: string): UnitFile => {
      const unit = plus({ ...base, id: 'hund-und-katze-rede', items: ['hund', item.id], type: 'translate', prompt: 'Frase sul cane.', answers: [text], full: `${text}.` })
      return { ...unit, lessons: unit.lessons.map((l) => ({ ...l, items: [...l.items, { kind: 'word', pos: 'verb', meaning: 'verbo', level: 'A1', examples: [{ text: 'Beispiel.', translation: 'Esempio.' }], ...item }] })) }
    }
    const handeln = { id: 'handeln', term: 'handeln', preterite: 'handelte' }
    expect(findingsOf(withVerb(handeln, 'Sie sagt, es handle sich um einen Hund'))).not.toContain('item-not-in-exercise')
    const verstehen = { id: 'verstehen', term: 'verstehen', preterite: 'verstand' }
    expect(findingsOf(withVerb(verstehen, 'Er sagt, die Hunde verstünden alles'))).not.toContain('item-not-in-exercise')
    const antun = { id: 'antun', term: 'antun', preterite: 'tat an', separable: true }
    expect(findingsOf(withVerb(antun, 'Er sagt, er tue dem Hund nichts an'))).not.toContain('item-not-in-exercise')
    // the prefix must be there, and the umlaut: a noun or a misspelling is not the verb
    expect(findingsOf(withVerb(antun, 'Er sagt, er tue dem Hund nichts'))).toContain('item-not-in-exercise')
    const stehen = { id: 'stehen', term: 'stehen', preterite: 'stand' }
    expect(findingsOf(withVerb(stehen, 'Der Hund schläft eine Stunde'))).toContain('item-not-in-exercise')
    expect(findingsOf(withVerb({ id: 'helfen', term: 'helfen', preterite: 'half' }, 'Er sagt, die Hunde hulfen allen'))).toContain('item-not-in-exercise')
  })

  it('knows a reflexive phrase when it is conjugated: the pronoun follows the person, the verb its subject', () => {
    /** The sample, with the phrase "sich Sorgen machen" among the items of its lesson. */
    const withPhrase = (unit: UnitFile): UnitFile => ({
      ...unit,
      lessons: unit.lessons.map((l) => ({ ...l, items: [...l.items, { kind: 'phrase', id: 'sich-sorgen-machen', term: 'sich Sorgen machen', meaning: 'preoccuparsi', level: 'A1', examples: [{ text: 'Ich mache mir Sorgen.', translation: 'Sono preoccupato.' }, { text: 'Mach dir keine Sorgen!', translation: 'Non preoccuparti!' }] }] })),
    })
    const of = (text: string): UnitFile => withPhrase(plus({ ...base, id: 'hund-und-katze-sorgen', items: ['hund', 'sich-sorgen-machen'], type: 'translate', prompt: 'Frase sul cane.', answers: [text], full: `${text}.` }))
    expect(findingsOf(of('Ich mache mir Sorgen um den Hund'))).not.toContain('item-not-in-exercise')
    expect(findingsOf(of('Der Hund muss sich keine Sorgen machen'))).not.toContain('item-not-in-exercise')
    expect(findingsOf(of('Der Hund macht mir Freude'))).toContain('item-not-in-exercise')
    expect(findingsOf(of('Der Hund macht viele Sorgen'))).toContain('item-not-in-exercise')
  })

  describe('a fixed phrase whose verb is conjugated', () => {
    const treffen: LessonItem = { kind: 'word', pos: 'verb', id: 'treffen', term: 'treffen', meaning: 'incontrare', level: 'A1', separable: false, auxiliary: 'hat', participle: 'getroffen', preterite: 'traf', present: { du: 'triffst', er: 'trifft' }, examples: [{ text: 'Er trifft den Hund.', translation: 'Incontra il cane.' }, { text: 'Wir treffen den Hund.', translation: 'Incontriamo il cane.' }] }
    /** The sample with `term` as a phrase and the taught verbs beside it, practised by one translation. */
    const phraseIn = (term: string, text: string, taught: readonly LessonItem[] = []): readonly string[] => {
      const phrase: LessonItem = { kind: 'phrase', id: 'fixed-phrase', term, meaning: 'x', level: 'A1', examples: [{ text: `${term}.`, translation: 'x' }, { text: `${term}!`, translation: 'x' }] }
      const unit = plus({ ...base, id: 'hund-und-katze-phrase', items: ['hund', 'fixed-phrase'], type: 'translate', prompt: 'Frase sul cane.', answers: [`${text}, der Hund`], full: `${text}, der Hund.` })
      return findingsOf({ ...unit, lessons: unit.lessons.map((l) => ({ ...l, items: [...l.items, ...taught, phrase] })) })
    }

    it.each([
      'Er trifft eine Entscheidung', 'Triffst du heute noch eine Entscheidung', 'Wir trafen gestern eine schwere Entscheidung',
      'Sie hat eine gute Entscheidung getroffen', 'Es ist Zeit, eine Entscheidung zu treffen', 'Er träfe nie allein eine Entscheidung',
    ])('knows "eine Entscheidung treffen" in "%s"', (text) => {
      expect(phraseIn('eine Entscheidung treffen', text, [treffen])).not.toContain('item-not-in-exercise')
    })

    it.each([
      ['in Kraft treten', 'Das Gesetz tritt morgen in Kraft'], ['in Kraft treten', 'Das Gesetz ist im Mai in Kraft getreten'], ['in Kraft treten', 'Als das Gesetz in Kraft trat'],
      ['Maßnahmen ergreifen', 'Die Stadt ergreift endlich Maßnahmen'], ['Maßnahmen ergreifen', 'Die Stadt ergriff neue Maßnahmen'], ['Maßnahmen ergreifen', 'Maßnahmen wurden ergriffen'],
    ])('knows "%s", whose verb the course does not teach alone, in "%s"', (term, text) => {
      expect(phraseIn(term, text)).not.toContain('item-not-in-exercise')
    })

    it.each([
      ['eine Entscheidung treffen', 'Er fällt eine Entscheidung'], ['eine Entscheidung treffen', 'Er macht eine Entscheidung'], ['eine Entscheidung treffen', 'Er trifft eine Freundin'],
      ['in Kraft treten', 'Das Gesetz bleibt in Kraft'], ['in Kraft treten', 'Das Gesetz tritt morgen auf'], ['Maßnahmen ergreifen', 'Die Stadt plant Maßnahmen'],
    ])('refuses "%s" in "%s": another verb, or another noun', (term, text) => {
      expect(phraseIn(term, text, [treffen])).toContain('item-not-in-exercise')
    })
  })
})

describe('reorder-tile-punctuation: a tile carries no final punctuation', () => {
  const order = (words: string[], answer: string[]): UnitFile => plus({ ...base, id: 'hund-und-katze-tiles', items: ['hund'], type: 'reorder', prompt: 'Il cane dorme.', words, answer })

  it('refuses a tile ending in a full stop, a comma or a question mark', () => {
    expect(findingsOf(order(['schläft.', 'Hund', 'Der'], ['Der', 'Hund', 'schläft.']))).toContain('reorder-tile-punctuation')
    expect(findingsOf(order(['Hund', 'Ja,', 'Der'], ['Ja,', 'Der', 'Hund']))).toContain('reorder-tile-punctuation')
    expect(findingsOf(order(['Hund', 'Der?'], ['Der?', 'Hund']))).toContain('reorder-tile-punctuation')
  })

  it('accepts plain words', () => {
    expect(findingsOf(order(['schläft', 'Hund', 'Der'], ['Der', 'Hund', 'schläft']))).not.toContain('reorder-tile-punctuation')
  })
})

describe('listening-key-unrelated: the right option agrees with the known translation', () => {
  it('warns when the key points at a meaning that shares nothing with the translation the course gives', () => {
    const unit = withExercise(6, (e) => (e.type === 'listening' ? { ...e, options: ['Il cane dorme.', 'Il pesce nuota.'], answer: 1 } : e))
    const out = build({ unit }).findings.filter((f) => f.code === 'listening-key-unrelated')
    expect(out).toHaveLength(1)
    expect(out[0]?.severity).toBe('warning')
  })

  it('warns when a wrong option is closer to the translation than the key, though the key shares a word with it', () => {
    const unit = withExercise(6, (e) => (e.type === 'listening' ? { ...e, options: ['Il cane dorme.', 'Il cane abbaia.'], answer: 1 } : e))
    expect(findingsOf(unit)).toContain('listening-key-unrelated')
  })

  it('compares options in digits with the digits a match gives, and is silent when the course gives none', () => {
    const unit = (answer: number, matched: boolean): UnitFile => {
      const listening: Exercise = { ...base, id: 'hund-und-katze-zahl', items: ['hund'], skill: 'listening', activity: 'listening', type: 'listening', spoken: 'Sieben', options: ['6', '7', '8'], answer }
      const match: Exercise = { ...base, id: 'hund-und-katze-zahlen', items: ['hund'], skill: 'reading', activity: 'cards', type: 'match', pairs: [{ left: 'sieben', right: '7' }, { left: 'acht', right: '8' }, { left: 'der Hund', right: 'il cane' }] }
      const start = plus(listening)
      const lesson = start.lessons[0]
      if (lesson === undefined) throw new Error('lesson')
      return matched ? { ...start, lessons: [{ ...lesson, exercises: [...lesson.exercises, match] }] } : start
    }
    expect(findingsOf(unit(2, true))).toContain('listening-key-unrelated')
    expect(findingsOf(unit(1, true))).not.toContain('listening-key-unrelated')
    expect(findingsOf(unit(2, false))).not.toContain('listening-key-unrelated')
  })

  it('is silent when the key agrees, and when nothing is known of the sentence', () => {
    expect(findingsOf(sampleUnit())).not.toContain('listening-key-unrelated')
    const unknown = withExercise(6, (e) => (e.type === 'listening' ? { ...e, spoken: 'Der Hund ist alt.', answer: 1 } : e))
    expect(findingsOf(unknown)).not.toContain('listening-key-unrelated')
  })
})

describe('translate-question-mark: a question is translated by a question', () => {
  const translate = (prompt: string, full: string): UnitFile => plus({ ...base, id: 'hund-und-katze-frage', items: ['hund'], type: 'translate', prompt, answers: [full], full })

  it('refuses a question shown with a full stop, and the reverse', () => {
    expect(findingsOf(translate('Il cane abbaia? (in casa)', 'Bellt der Hund.'))).toContain('translate-question-mark')
    expect(findingsOf(translate('Il cane abbaia.', 'Bellt der Hund?'))).toContain('translate-question-mark')
  })

  it('accepts a question with a trailing hint', () => {
    expect(findingsOf(translate('Il cane abbaia? (in casa)', 'Bellt der Hund?'))).not.toContain('translate-question-mark')
  })
})

describe('the answer key of a unit', () => {
  it('prints "asked => right option" for every choice and listening exercise', () => {
    const built = buildContent(sampleTree(), NOW)
    const model = built.models[0]
    if (model === undefined) throw new Error('model')
    const lines = answerKeysOf(model, 'tiere').map(describeKey)
    expect(lines).toEqual([
      'hund-und-katze-hund-wahl  [choice, #1]  Come si dice «cane»?  =>  Hund',
      'hund-und-katze-katze-wahl  [choice, #3]  Come si dice «gatto»?  =>  Katze',
      'hund-und-katze-hund-hoeren  [listening, #1]  Der Hund schläft.  =>  Il cane dorme.',
    ])
  })
})
