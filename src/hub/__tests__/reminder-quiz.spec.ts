import { judgeNotificationContent } from '@dominevo/types'
import { describe, expect, it } from 'vitest'
import type { Lesson, LessonItem, LevelContent, Topic } from '../../shared/content-schema.js'
import { addDictionaryWord, addWords, completeReview, emptyProgress, setActivities, type Progress } from '../../shared/progress.js'
import { recogniseCard } from '../../shared/id-maps.js'
import { wordCardOf } from '../../shared/dictionary/review-words.js'
import { says, verb, wholeCourse } from '../../shared/sentences/__tests__/course.js'
import { quizSteps, type QuizStep } from '../reminder-quiz.js'
import { POSTPONE_CHOICES, reminderNotice } from '../reminder-text.js'

const NOW = new Date('2026-03-09T19:10:00.000Z')
const KEY = 'rem:u1:2026-03-09:0'
const KEYS = Array.from({ length: 24 }, (_, i) => `rem:u1:2026-03-09:${i}`)

const noun = (id: string, term: string, meaning: string, extra: Partial<Pick<LessonItem, 'level'>> = {}): LessonItem => ({
  id,
  kind: 'word',
  pos: 'noun',
  term,
  meaning,
  level: 'A1',
  gender: 'masculine',
  examples: [says(`Das ist ${term}.`)],
  ...extra,
})

const adverb = (id: string, term: string, meaning: string): LessonItem => ({ id, kind: 'word', pos: 'adverb', term, meaning, level: 'A1', examples: [says(`${term}.`)] })

function lesson(id: string, topic: Topic, items: readonly LessonItem[]): Lesson {
  return { id, title: id, canDo: 'So farlo.', topic, grammar: 'nomi', intro: { text: 'Regola.', examples: [says('Eins.'), says('Zwei.')] }, items: [...items], exercises: [] }
}

function level(lessons: readonly Lesson[], to: 'de' | 'nl' = 'de'): LevelContent {
  return { id: 'a1', from: 'it', to, level: 'A1', title: 'A1', version: '1.0.0', units: [{ schemaVersion: 2, pair: `it-${to}`, level: 'A1', id: 'unita', title: 'Unità', lessons: [...lessons] }] }
}

/** A learner at A2 with a due card for each of the named items. */
function learner(...itemIds: readonly string[]): Progress {
  return { ...addWords(emptyProgress('it-de', NOW), itemIds.map((id) => ({ id: recogniseCard(id) })), NOW), level: 'A2' }
}

const HOME = lesson('casa', 'personal', [noun('hund', 'Hund', 'il cane'), noun('katze', 'Katze', 'il gatto'), noun('vogel', 'Vogel', "l'uccello")])
const WORK = lesson('ufficio', 'work', [noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia'), noun('buero', 'Büro', "l'ufficio")])
const COURSE = [level([HOME, WORK])]

const textsOf = (step: QuizStep | undefined): readonly string[] => (step?.choices ?? []).map((choice) => choice.text)
const rightOf = (step: QuizStep | undefined): string | undefined => step?.choices.find((choice) => choice.id === step.correct)?.text
const wrongOf = (step: QuizStep | undefined): readonly string[] => (step?.choices ?? []).filter((choice) => choice.id !== step?.correct).map((choice) => choice.text)
const ask = (modules: readonly LevelContent[], progress: Progress, count = 3, occurrenceKey = KEY): readonly QuizStep[] => quizSteps({ modules, progress, now: NOW, occurrenceKey, count })

describe('the words a reminder asks', () => {
  it('asks a due word with its article and three meanings, one of them right', () => {
    const [step, ...rest] = ask(COURSE, learner('hund'))
    expect(rest).toEqual([])
    expect(step).toMatchObject({ step: 's1', kind: 'word', cardId: 'hund:recognise', subject: 'der Hund' })
    expect(step?.choices.map((choice) => choice.id)).toEqual(['a', 'b', 'c'])
    expect(rightOf(step)).toBe('il cane')
    expect(new Set(textsOf(step)).size).toBe(3)
  })

  it('asks as many as the setting says and never more than the due words', () => {
    const progress = learner('hund', 'katze')
    expect(ask(COURSE, progress, 3).map((s) => s.step)).toEqual(['s1', 's2'])
    expect(ask(COURSE, progress, 1)).toHaveLength(1)
    expect(ask(COURSE, progress, 0)).toEqual([])
  })

  it('gives the same questions for the same occurrence, and another order for another', () => {
    const progress = learner('hund', 'katze', 'vogel')
    expect(ask(COURSE, progress)).toEqual(ask(COURSE, progress))
    const orders = new Set(KEYS.map((key) => JSON.stringify(ask(COURSE, progress, 3, key).map((s) => [s.cardId, s.correct]))))
    expect(orders.size).toBeGreaterThan(3)
  })

  it('takes the wrong meanings from another lesson topic first', () => {
    for (const key of KEYS) expect(wrongOf(ask(COURSE, learner('hund'), 3, key)[0]).toSorted()).not.toContain('il gatto')
    // With nothing elsewhere, the words of its own lesson do.
    expect(wrongOf(ask([level([HOME])], learner('hund'))[0]).toSorted()).toEqual(['il gatto', "l'uccello"])
  })

  it('takes them from words of the same kind, at the level of the learner or below', () => {
    const other = lesson('altro', 'work', [adverb('heute', 'heute', 'oggi'), noun('amt', 'Amt', "l'ente", { level: 'B1' }), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    for (const key of KEYS) expect(wrongOf(ask([level([HOME, other])], learner('hund'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
  })
})

describe('a choice does not name the word it is the meaning of', () => {
  const others = lesson('altro', 'work', [noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
  const shownFor = (term: string, meaning: string): string | undefined => rightOf(ask([level([lesson('uno', 'personal', [noun('x', term, meaning)]), others])], learner('x'))[0])

  it.each([
    ['Autor', 'autore (una donna: «die Autorin»)', 'autore'],
    ['Haar', 'capello (singolo); i capelli: die Haare', 'capello (singolo)'],
    ['Steuer', 'imposta, tassa («das Steuer», neutro, è il volante)', 'imposta, tassa'],
    ['Abgas', '(das) Abgas: gas di scarico', 'gas di scarico'],
  ])('%s: the note of the meaning that writes the word is left out', (term, meaning, shown) => {
    expect(shownFor(term, meaning)).toBe(shown)
  })

  it.each([
    ['Film', 'film'],
    ['Pass', 'passaporto'],
    ['Internet', 'Internet (sempre senza plurale)'],
    ['Schloss', 'castello (anche: serratura)'],
    ['da', 'poiché; come avverbio: dato che'],
  ])('%s: a meaning with no such note stays whole', (term, meaning) => {
    expect(shownFor(term, meaning)).toBe(meaning)
  })

  it('asks a word whose meaning fits once that note is out', () => {
    expect(shownFor('Eindruck', 'impressione (einen guten Eindruck machen: fare una buona impressione)')).toBe('impressione')
  })

  it('leaves the same note out of a wrong meaning', () => {
    const jobs = lesson('lavoro', 'work', [noun('autor', 'Autor', 'autore (una donna: «die Autorin»)'), noun('leser', 'Leser', 'lettore (una donna: «die Leserin»)')])
    expect(wrongOf(ask([level([HOME, jobs])], learner('hund'))[0]).toSorted()).toEqual(['autore', 'lettore'])
  })
})

describe('a wrong meaning is certainly wrong', () => {
  it('is never a meaning of another word written the same, nor one that holds it', () => {
    const park = lesson('parco', 'public', [noun('bank-sitz', 'Bank', 'la panchina'), noun('sitzbank', 'Sitzbank', 'la panchina'), noun('parkbank', 'Parkbank', 'la panchina del parco'), noun('geldhaus', 'Geldhaus', 'banca')])
    const money = lesson('soldi', 'work', [noun('bank-geld', 'Bank', 'la banca; istituto'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    for (const key of KEYS) {
      const [step] = ask([level([park, money])], learner('bank-geld'), 3, key)
      expect(rightOf(step)).toBe('la banca; istituto')
      expect(wrongOf(step).toSorted()).toEqual(['il tavolo', 'la sedia'])
    }
  })

  it('counts the meaning of the learner own dictionary word written the same', () => {
    const park = lesson('parco', 'public', [noun('sitzbank', 'Sitzbank', 'la panchina'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const money = lesson('soldi', 'work', [noun('bank-geld', 'Bank', 'la banca')])
    const added = addDictionaryWord(learner('bank-geld'), 'wd.de.bank.0000001', { term: 'Bank', meaning: 'panchina', pos: 'noun' }, NOW)
    if (!added.ok) throw new Error('the word was not added')
    for (const key of KEYS) {
      const step = ask([level([park, money])], added.progress, 3, key).find((s) => s.cardId === 'bank-geld:recognise')
      expect(wrongOf(step).toSorted()).toEqual(['il tavolo', 'la sedia'])
    }
  })

  it('is never the meaning of a word whose note names the word asked', () => {
    // `Fleischer` is given as another word for `Metzger`: as a choice for `Fleischer` it would be right.
    const shops = lesson('negozi', 'public', [noun('metzger', 'Metzger', 'macellaio (al nord: «Fleischer»)'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const own = lesson('mestieri', 'work', [noun('fleischer', 'Fleischer', 'chi vende carne')])
    for (const key of KEYS) expect(wrongOf(ask([level([shops, own])], learner('fleischer'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
  })

  it('is refused both ways when one of the two words names the other', () => {
    const states = lesson('stati', 'public', [noun('land', 'Land', 'paese, nazione'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const home = lesson('regioni', 'work', [noun('bundesland', 'Bundesland', 'Land, stato federato (in Germania e in Austria)')])
    for (const key of KEYS) {
      expect(wrongOf(ask([level([states, home])], learner('bundesland'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
      expect(wrongOf(ask([level([states, home])], learner('land'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
    }
  })

  it('is refused both ways when a note of one holds a meaning of the other', () => {
    // `Schloss` is a lock too, and says so in brackets only.
    const locks = lesson('serrature', 'public', [noun('tuerschloss', 'Türverriegelung', 'serratura'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const castle = lesson('castelli', 'work', [noun('schloss', 'Schloss', 'castello (anche: serratura)')])
    for (const key of KEYS) {
      expect(wrongOf(ask([level([locks, castle])], learner('schloss'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
      expect(wrongOf(ask([level([locks, castle])], learner('tuerschloss'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
    }
  })

  it('does not offer the net for the Internet, nor the Internet for the net', () => {
    const nets = lesson('reti', 'public', [noun('internet', 'Internet', 'Internet (sempre senza plurale)'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const net = lesson('rete', 'work', [noun('netz', 'Netz', 'rete (anche Internet)')])
    for (const key of KEYS) for (const word of ['netz', 'internet']) expect(wrongOf(ask([level([nets, net])], learner(word), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
  })

  it('is never longer than a choice can be, and a word whose own meaning is too long is not asked', () => {
    const long = 'x'.repeat(61)
    const other = lesson('altro', 'work', [noun('lang', 'Lang', long), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')])
    const modules = [level([HOME, other])]
    for (const key of KEYS) expect(wrongOf(ask(modules, learner('hund'), 3, key)[0]).toSorted()).toEqual(['il tavolo', 'la sedia'])
    expect(ask(modules, learner('lang'))).toEqual([])
    for (const step of ask(modules, learner('hund', 'katze', 'vogel', 'tisch', 'stuhl', 'lang'), 10)) for (const text of textsOf(step)) expect(text.length).toBeLessThanOrEqual(60)
  })

  it('does not ask a word that has fewer than two, and the next due word takes its place', () => {
    const alone = lesson('solo', 'work', [adverb('heute', 'heute', 'oggi'), adverb('morgen', 'morgen', 'domani')])
    const steps = ask([level([HOME, alone])], learner('heute', 'hund'), 1)
    expect(steps.map((s) => [s.step, s.cardId])).toEqual([['s1', 'hund:recognise']])
  })
})

describe('a word the learner took from the dictionary', () => {
  it('is asked with the meaning it was added with', () => {
    const added = addDictionaryWord(emptyProgress('it-de', NOW), 'wd.de.fahren.0000001', { term: 'Fenster', meaning: 'finestra', pos: 'noun' }, NOW)
    if (!added.ok) throw new Error('the word was not added')
    const [step] = ask(COURSE, { ...added.progress, level: 'A1' })
    expect(step).toMatchObject({ kind: 'word', cardId: wordCardOf('wd.de.fahren.0000001'), subject: 'Fenster' })
    expect(rightOf(step)).toBe('finestra')
    expect(wrongOf(step)).toHaveLength(2)
  })

  it('is not asked when its part of speech is unknown: no wrong meaning would be certain', () => {
    const added = addDictionaryWord(emptyProgress('it-de', NOW), 'wd.de.fahren.0000001', { term: 'Fenster', meaning: 'finestra' }, NOW)
    if (!added.ok) throw new Error('the word was not added')
    expect(ask(COURSE, added.progress)).toEqual([])
  })
})

describe('one sentence with its preposition taken out', () => {
  const warten = verb('warten', 'warten', 'auf', 'accusative', [says('Ich warte auf den Bus.', "Aspetto l'autobus.")])
  const verbs = lesson('verbi', 'public', [{ ...warten, level: 'A1' }])
  const modules = [level([HOME, WORK, verbs])]
  const withSentences = (progress: Progress): Progress => setActivities(progress, ['cards', 'sentences'], NOW)

  it('is the last of two or more questions when the learner does sentences', () => {
    const steps = ask(modules, withSentences(learner('hund', 'katze', 'vogel', 'warten')), 3)
    expect(steps.map((s) => s.kind)).toEqual(['word', 'word', 'sentence'])
    // It takes the place of a word: two due words are two questions, never three.
    expect(ask(modules, withSentences(learner('hund', 'katze', 'warten')), 3).map((s) => s.kind)).toEqual(['word', 'sentence'])
    const last = steps.at(-1)
    expect(last).toMatchObject({ step: 's3', subject: 'Ich warte ___ den Bus.', lessonId: 'verbi' })
    expect(last?.cardId.startsWith('gap-warten-')).toBe(true)
    expect(rightOf(last)).toBe('auf')
    expect(last?.choices).toHaveLength(3)
    expect(last?.reveal).toContain('«warten» vuole «auf»')
  })

  it('is left out for one question, for a learner who turned sentences off, and for a word never met', () => {
    expect(ask(modules, withSentences(learner('hund', 'warten')), 1).map((s) => s.kind)).toEqual(['word'])
    expect(ask(modules, setActivities(learner('hund', 'katze', 'warten'), ['cards'], NOW), 3).every((s) => s.kind === 'word')).toBe(true)
    expect(ask(modules, withSentences(learner('hund', 'katze')), 3).every((s) => s.kind === 'word')).toBe(true)
  })

  it('is not asked again on the day the learner answered it', () => {
    const progress = withSentences(learner('hund', 'katze', 'warten'))
    const id = ask(modules, progress, 3).at(-1)?.cardId ?? ''
    const answered = completeReview(progress, '2026-03-09', [`r0/${id}`], NOW)
    expect(ask(modules, answered, 3).every((s) => s.kind === 'word')).toBe(true)
  })
})

describe('the reminder as it is raised', () => {
  it('is a content the centre accepts, with as many end titles as scores', () => {
    const steps = ask(COURSE, learner('hund', 'katze', 'vogel', 'tisch', 'stuhl', 'buero'), 10)
    expect(steps).toHaveLength(6)
    const notice = reminderNotice('it', { dueCount: 6, steps, learned: 'de' })
    const verdict = judgeNotificationContent(notice.content)
    expect(verdict).toMatchObject({ ok: true })
    expect(notice.content?.tree).toEqual({ kind: 'column', children: [] })
    // Opened, the question stands on its own: the line above it does not ask the first word a second time.
    expect(notice.content?.summary).toBe('Tedesco · 6 parole da ripassare')
    expect(notice.content?.ask?.steps).toHaveLength(6)
    expect(notice.content?.ask?.end.titles).toHaveLength(7)
    expect(notice.content?.ask?.steps[0]).toMatchObject({ id: 's1', prompt: 'Che cosa significa?', progress: '1 di 6' })
  })

  it('is plain, with no question, when nothing is asked', () => {
    const notice = reminderNotice('it', { dueCount: 2, steps: [], learned: 'de' })
    expect(notice.content).toBeUndefined()
    expect(notice).toMatchObject({ title: 'È ora di esercitarsi', body: 'Tedesco · 2 parole da ripassare' })
  })

  it('says the first word in its body, which is all a phone without the buttons shows', () => {
    const steps = ask(COURSE, learner('hund'))
    expect(reminderNotice('it', { dueCount: 1, steps, learned: 'de' }).body).toBe('Tedesco · 1 parola da ripassare. Ricordi che cosa significa «der Hund»? Tocca per ripassare.')
    expect(reminderNotice('en', { dueCount: 3, steps, learned: 'de' }).body).toBe('German · 3 words are due for review. Do you remember what “der Hund” means? Tap to review.')
  })

  it('offers to be sent later, in words a button can hold', () => {
    for (const locale of ['it', 'en']) {
      const { choices } = reminderNotice(locale, { dueCount: 1, steps: [], learned: 'de' })
      expect(choices.map((choice) => choice.id)).toEqual([POSTPONE_CHOICES.hour, POSTPONE_CHOICES.morning])
      for (const choice of choices) expect(choice.label.length).toBeLessThanOrEqual(24)
    }
    expect(reminderNotice('it', { dueCount: 1, steps: [], learned: 'de' }).choices.map((choice) => choice.label)).toEqual(['Tra 1 ora', 'Domani mattina'])
  })
})

describe('on the published course', () => {
  const course = wholeCourse()
  const items = course.flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((l) => l.items)))
  const everything: Progress = { ...addWords(emptyProgress('it-de', NOW), items.map((item) => ({ id: recogniseCard(item.id) })), NOW), level: 'B1' }

  it('asks ten questions the centre accepts, the last a sentence, whatever the reminder', () => {
    for (const key of KEYS) {
      const steps = ask(course, everything, 10, key)
      expect(steps.map((s) => s.kind)).toEqual([...Array.from({ length: 9 }, () => 'word'), 'sentence'])
      for (const step of steps) {
        expect(step.subject.length).toBeLessThanOrEqual(200)
        expect(new Set(textsOf(step)).size).toBe(3)
        for (const text of textsOf(step)) expect(text.length).toBeLessThanOrEqual(60)
      }
      expect(judgeNotificationContent(reminderNotice('it', { dueCount: items.length, steps, learned: 'de' }).content)).toMatchObject({ ok: true })
    }
  })
})
