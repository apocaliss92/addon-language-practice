import { describe, expect, it } from 'vitest'
import type { LessonItem } from '../../content-schema.js'
import { listening, reorder, translate } from '../../../rn-app/model/__tests__/make.js'
import { impossibleBefore, phraseOf, WRONG_WITH } from '../german.js'
import { MAX_SENTENCE_OPTION_LENGTH, NOTIFICATION_OPTIONS, sentenceCards } from '../sentence-cards.js'
import { courseLevel, levelWith, says, verb, wholeCourse } from './course.js'

const cardsOf = (...items: readonly LessonItem[]) => sentenceCards({ modules: [levelWith(items)] })
const warten = (text: string) => verb('warten', 'warten', 'auf', 'accusative', [says(text)])

describe('a sentence with its preposition taken out', () => {
  it('has one gap, the answer among the options, the translation and the reason', () => {
    const [card] = cardsOf(verb('warten', 'warten', 'auf', 'accusative', [says('Ich warte auf den Bus.', "Aspetto l'autobus.")]))
    expect(card).toMatchObject({ kind: 'preposition', itemId: 'warten', lessonId: 'lezione', level: 'A2', sentence: 'Ich warte ___ den Bus.', full: 'Ich warte auf den Bus.', translation: "Aspetto l'autobus.", answer: 'auf' })
    expect(card?.options).toContain('auf')
    expect(card?.options).toHaveLength(4)
    expect(card?.explanation).toBe("«warten» vuole «auf» e poi l'accusativo. Significa: significato di warten.")
  })

  it('writes the reflexive verb with its pronoun', () => {
    const [card] = cardsOf(verb('kuemmern', 'kümmern', 'um', 'accusative', [says('Sie kümmert sich um die Kinder.')], { reflexive: true }))
    expect(card?.explanation).toContain('«sich kümmern» vuole «um»')
  })

  it('says the meaning alone when the course writes the use before it', () => {
    const [card] = cardsOf({ ...warten('Ich warte auf Anna.'), meaning: 'warten (auf + acc.): aspettare' })
    expect(card?.explanation).toMatch(/Significa: aspettare\.$/)
    const [inside] = cardsOf({ ...warten('Ich warte auf Anna.'), meaning: 'aspettare (warten auf + acc.: qualcuno)' })
    expect(inside?.explanation).toMatch(/Significa: aspettare\.$/)
    const [plain] = cardsOf({ ...warten('Ich warte auf Anna.'), meaning: 'scambiare (per)' })
    expect(plain?.explanation).toMatch(/Significa: scambiare \(per\)\.$/)
    const [short] = cardsOf({ ...warten('Ich warte auf Anna.'), meaning: 'aspettare; il luogo: in + dat.' })
    expect(short?.explanation).toMatch(/in \+ dat\.$/)
    expect(short?.explanation).not.toMatch(/\.\.$/)
    const [date] = cardsOf(warten('Ich warte am 3. Mai auf Anna.'))
    expect(date?.sentence).toBe('Ich warte am 3. Mai ___ Anna.')
  })

  it('is made only where the gap is certain', () => {
    const none = (text: string): void => expect(cardsOf(warten(text)), text).toEqual([])
    none('Du musst hier warten.') // no preposition
    none('Ich warte auf dem Bahnhof auf den Bus.') // twice
    none('Auf den Bus warte ich.') // the first word
    none('Ich warte auf dem Bahnhof.') // the case is not the one the word governs: a place
    none('Er wartet darauf.') // no word of its own
    none('Ich warte auf den Bus. Heute kommt er nicht.') // two sentences
    none('Er macht das Licht auf.') // nothing after it
    none('Er wartet auf acht Leute.') // no noun phrase that can be read
  })

  it('leaves out a contracted form and the infinitive with um', () => {
    expect(cardsOf(verb('teilnehmen', 'teilnehmen', 'an', 'dative', [says('Nimmst du am Kurs teil?')]))).toEqual([])
    expect(cardsOf(verb('entschliessen', 'entschließen', 'zu', 'dative', [says('Ich habe mich entschlossen zu kündigen.')]))).toEqual([])
    expect(cardsOf(verb('bemuehen', 'bemühen', 'um', 'accusative', [says('Er bemüht sich um Arbeit, um Geld zu haben.')]))).toEqual([])
    expect(cardsOf(verb('kuemmern', 'kümmern', 'um', 'accusative', [says('Es ist gut, mich um meine Eltern zu kümmern.')]))).toEqual([])
  })
})

describe('the wrong options', () => {
  it('for a word nobody checked are only prepositions the case after the gap rules out', () => {
    const [accusative] = cardsOf(verb('neu', 'neuen', 'auf', 'accusative', [says('Ich neue auf das Haus.')]))
    expect(accusative?.options.filter((o) => o !== 'auf').every((o) => ['mit', 'von', 'zu', 'nach', 'bei', 'aus'].includes(o))).toBe(true)
    const [dative] = cardsOf(verb('neu', 'neuen', 'mit', 'dative', [says('Ich neue mit einer Freundin.')]))
    expect(dative?.options.filter((o) => o !== 'mit').every((o) => ['für', 'um', 'gegen', 'durch', 'ohne'].includes(o))).toBe(true)
  })

  it('a word nobody checked, before words that show no case, gives no card', () => {
    expect(cardsOf(verb('neu', 'neuen', 'auf', 'accusative', [says('Ich neue auf Anna.'), says('Ich neue auf den Park.')]))).toEqual([])
  })

  it('never hold another preposition the same word governs', () => {
    const other: LessonItem = { ...verb('warten-zwei', 'warten', 'an', 'dative', [says('Er wartet hier.')]) }
    const [card] = cardsOf(warten('Ich warte auf Anna.'), other)
    expect(card?.options).not.toContain('an')
  })

  it('no checked list names the preposition the word governs in the course', () => {
    for (const module of wholeCourse()) for (const unit of module.units) for (const lesson of unit.lessons) for (const item of lesson.items) {
      if (item.governs?.preposition !== undefined) expect(WRONG_WITH[item.id] ?? [], item.id).not.toContain(item.governs.preposition)
    }
  })

  it('read the case off the first word, and say nothing when it fits two', () => {
    expect(phraseOf('das')).toEqual({ case: 'accusative' })
    expect(phraseOf('meinem')).toEqual({ case: 'dative' })
    expect(phraseOf('unser')).toEqual({ case: 'accusative' })
    expect(phraseOf('unserer')).toEqual({ case: 'dative' })
    for (const either of ['den', 'ihr', 'uns', 'meinen', 'Anna']) expect(phraseOf(either), either).toEqual({ case: null })
    for (const none of ['acht', '20', 'kündigen']) expect(phraseOf(none), none).toBeNull()
    expect(impossibleBefore({ case: null })).toEqual([])
  })
})

describe('where the sentences come from', () => {
  const plain = verb('warten', 'warten', 'auf', 'accusative', [says('Du musst hier warten.')])
  const withItem = <T extends object>(exercise: T): T & { items: string[] } => ({ ...exercise, items: ['warten'] })

  it('also from the exercises written in both languages', () => {
    const exercises = [withItem(translate('t', 'Aspetto Anna.', ['Ich warte auf Anna.'])), withItem(listening('l', 'Wir warten auf Mia.', ['Aspettiamo Mia.', 'Vediamo Mia.'], 0)), withItem(reorder('r', 'Aspetti Tom?', ['auf', 'Tom', 'Du wartest'], ['Du wartest', 'auf', 'Tom']))]
    const cards = sentenceCards({ modules: [levelWith([plain], exercises)] })
    expect(cards.map((c) => [c.full, c.translation])).toEqual([['Ich warte auf Anna.', 'Aspetto Anna.'], ['Wir warten auf Mia.', 'Aspettiamo Mia.'], ['Du wartest auf Tom?', 'Aspetti Tom?']])
  })

  it('not from one whose translation holds a hint, nor from one that does not use the word', () => {
    const exercises = [withItem(translate('t', 'Aspetto Anna. (verbo + «auf»)', ['Ich warte auf Anna.'])), withItem(translate('u', 'Sono arrabbiato con Anna.', ['Ich bin böse auf Anna.']))]
    expect(sentenceCards({ modules: [levelWith([plain], exercises)] })).toEqual([])
  })

  it('the same sentence once, and only the words that are accepted', () => {
    const twice = levelWith([verb('warten', 'warten', 'auf', 'accusative', [says('Ich warte auf Anna.'), says('Ich warte auf Anna.')]), verb('hoffen', 'hoffen', 'auf', 'accusative', [says('Ich hoffe auf Hilfe.')])])
    expect(sentenceCards({ modules: [twice] })).toHaveLength(2)
    expect(sentenceCards({ modules: [twice], accepts: (id) => id === 'hoffen' }).map((c) => c.itemId)).toEqual(['hoffen'])
  })

  it('nothing for a language nobody described', () => {
    expect(sentenceCards({ modules: [levelWith([warten('Ich warte auf Anna.')], [], 'nl')] })).toEqual([])
    expect(sentenceCards({ modules: [] })).toEqual([])
  })
})

describe('the published course', () => {
  const cards = sentenceCards({ modules: wholeCourse() })

  it('gives cards that hold together: one gap, the answer once, ids of their own', () => {
    expect(cards.length).toBeGreaterThan(70)
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length)
    for (const card of cards) {
      expect(card.sentence.split('___'), card.id).toHaveLength(2)
      expect(card.sentence.replace('___', card.answer)).toBe(card.full)
      expect(card.options.filter((o) => o === card.answer)).toHaveLength(1)
      expect(new Set(card.options).size).toBe(card.options.length)
      expect(card.options.length).toBeGreaterThanOrEqual(3)
      expect(card.options.length).toBeLessThanOrEqual(4)
      expect(card.options.every((o) => o.length <= MAX_SENTENCE_OPTION_LENGTH)).toBe(true)
      expect(card.id).toMatch(/^gap-[a-z0-9-]+$/)
      expect(card.id.length).toBeLessThanOrEqual(80)
    }
  })

  it('gives the same cards, by the same ids, with exactly three options for a notification', () => {
    const three = sentenceCards({ modules: wholeCourse(), options: NOTIFICATION_OPTIONS })
    expect(three.map((c) => c.id)).toEqual(cards.map((c) => c.id))
    expect(three.every((c) => c.options.length === 3 && c.options.includes(c.answer))).toBe(true)
  })

  it('keeps the id of a card when the course grows around it', () => {
    const alone = new Set(sentenceCards({ modules: [courseLevel('a2')] }).map((c) => c.id))
    expect(cards.filter((c) => c.level === 'A2').every((c) => alone.has(c.id))).toBe(true)
  })
})
