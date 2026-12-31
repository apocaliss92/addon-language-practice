import { describe, expect, it } from 'vitest'
import type { LessonItem } from '../../content-schema.js'
import type { Adjective, Noun, Verb } from '../../content/item.js'
import { levelWith, says, wholeCourse } from '../../sentences/__tests__/course.js'
import { formCards, formKindOf, type FormCard } from '../form-cards.js'

const base = { level: 'A1' as const, examples: [says('Ein Beispiel.')] }
const verb = (id: string, term: string, extra: Partial<Verb>): Verb => ({ ...base, kind: 'word', id, pos: 'verb', term, meaning: `significato di ${term}`, ...extra })
const noun = (id: string, term: string, extra: Partial<Noun>): Noun => ({ ...base, kind: 'word', id, pos: 'noun', term, meaning: `significato di ${term}`, ...extra })
const adjective = (id: string, term: string, extra: Partial<Adjective>): Adjective => ({ ...base, kind: 'word', id, pos: 'adjective', term, meaning: `significato di ${term}`, ...extra })
const cards = (...items: readonly LessonItem[]): readonly FormCard[] => formCards([levelWith(items)])
const shown = (list: readonly FormCard[]): readonly string[] => list.map((c) => `${c.prompt} = ${c.answer}`)

const KOMMEN = verb('kommen', 'kommen', { auxiliary: 'ist', participle: 'gekommen', preterite: 'kam' })
const HUND = noun('hund', 'Hund', { gender: 'masculine', plural: 'Hunde', meaning: 'cane' })

describe('the forms of a verb', () => {
  it('asks the persons that are stored, and none that are not', () => {
    expect(shown(cards(verb('fahren', 'fahren', { present: { du: 'fährst', er: 'fährt' } })))).toEqual(['du ___ = fährst', 'er/sie/es ___ = fährt'])
  })

  it('does not ask a person whose form is the verb itself', () => {
    expect(shown(cards(verb('koennen', 'können', { present: { ich: 'kann', wir: 'können', sie: 'können' } })))).toEqual(['ich ___ = kann'])
  })

  it('leaves the separable part written after the gap', () => {
    expect(shown(cards(verb('fernsehen', 'fernsehen', { separable: true, present: { du: 'siehst fern' }, preterite: 'sah fern' })))).toEqual(['du ___ fern = siehst', 'er/sie/es ___ fern = sah'])
  })

  it('asks the auxiliary with the participle, and the preterite', () => {
    const [perfect, preterite] = cards(KOMMEN)
    expect(perfect).toMatchObject({ id: 'form-kommen-perfect', kind: 'perfect', prompt: 'er/sie/es ___', answer: 'ist gekommen', full: 'er/sie/es ist gekommen' })
    expect(perfect?.explanation).toContain('«sein»')
    expect(preterite).toMatchObject({ id: 'form-kommen-preterite', prompt: 'er/sie/es ___', answer: 'kam' })
  })

  it('writes the auxiliary when both are right for the verb', () => {
    expect(shown(cards(verb('schwimmen', 'schwimmen', { auxiliary: 'ist', participle: 'geschwommen' })))).toEqual(['er/sie/es ist ___ = geschwommen'])
  })

  it('writes `sich` for a reflexive verb, and asks no person whose pronoun is not stored', () => {
    const reflexive = verb('bewerben', 'bewerben', { reflexive: true, auxiliary: 'hat', participle: 'beworben', preterite: 'bewarb', present: { du: 'bewirbst', er: 'bewirbt' } })
    expect(shown(cards(reflexive))).toEqual(['er/sie/es ___ sich = bewirbt', 'er/sie/es hat sich ___ = beworben', 'er/sie/es ___ sich = bewarb'])
    expect(cards(reflexive).at(-1)?.explanation).toContain('bewarb sich')
    expect(shown(cards(verb('anmelden', 'anmelden', { reflexive: true, separable: true, preterite: 'meldete an' })))).toEqual(['er/sie/es ___ sich an = meldete'])
  })
})

describe('the forms of a noun and of an adjective', () => {
  it('asks the plural after the article of the plural', () => {
    expect(cards(HUND)[0]).toMatchObject({ id: 'form-hund-plural', prompt: 'der Hund, die ___', answer: 'Hunde', full: 'der Hund, die Hunde', speech: 'die Hunde' })
  })

  it('asks nothing of a noun with no plural, or with no form written', () => {
    expect(cards(noun('milch', 'Milch', { gender: 'feminine', plural: null }), noun('eltern', 'Eltern', { pluralOnly: true }), noun('x', 'Xyz', { gender: 'neuter' }))).toEqual([])
  })

  it('asks the comparative', () => {
    expect(cards(adjective('gut', 'gut', { comparative: 'besser', superlative: 'am besten' }))[0]).toMatchObject({ prompt: 'gut, ___', answer: 'besser', full: 'gut, besser', explanation: 'Il superlativo è «am besten».' })
  })
})

describe('a form in doubt is not asked', () => {
  it('when two words of the course are written the same and their forms differ', () => {
    const [one, two] = [verb('haengen-1', 'hängen', { preterite: 'hing' }), verb('haengen-2', 'hängen', { preterite: 'hängte' })]
    expect(cards(one, two)).toEqual([])
    expect(cards(one)).toHaveLength(1)
  })

  it('when German has a second form that is as right as the stored one', () => {
    expect(cards(noun('pizza', 'Pizza', { gender: 'feminine', plural: 'Pizzas' }), adjective('nass', 'nass', { comparative: 'nasser' }))).toEqual([])
  })

  it('when the meaning of the word already writes it', () => {
    expect(cards(noun('nudel', 'Nudel', { gender: 'feminine', plural: 'Nudeln', meaning: 'pasta (quasi sempre al plurale: Nudeln)' }))).toEqual([])
  })

  it('in a language whose forms nobody described', () => {
    expect(formCards([levelWith([KOMMEN], [], 'nl')])).toEqual([])
  })
})

describe('the published course', () => {
  const all = formCards(wholeCourse())
  const stored = new Map(wholeCourse().flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((l) => l.items.map((i) => [i.id, JSON.stringify(i)] as const)))))

  it('gives cards of every kind, each with an id of its own', () => {
    expect(new Set(all.map((c) => c.kind))).toEqual(new Set(['present', 'perfect', 'preterite', 'plural', 'comparative']))
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length)
    expect(all.length).toBeGreaterThan(1500)
    expect(all.every((c) => formKindOf(c.id) === c.kind)).toBe(true)
  })

  const termOf = (card: FormCard): string => {
    const item: unknown = JSON.parse(stored.get(card.itemId) ?? '{}')
    return typeof item === 'object' && item !== null && 'term' in item && typeof item.term === 'string' ? item.term : ''
  }
  const asked = (kind: FormCard['kind']): ReadonlySet<string> => new Set(all.filter((c) => c.kind === kind).map(termOf))

  it('asks only the participle of a verb whose auxiliary turns on its meaning or its object (`ist gefahren`, `hat den Bus gefahren`)', () => {
    for (const term of ['fahren', 'fliegen', 'frieren', 'laufen', 'schmelzen', 'verbrennen', 'surfen', 'einlenken', 'heilen', 'ausziehen', 'blättern', 'zerreißen', 'jagen', 'anstoßen']) {
      const perfect = all.filter((c) => c.kind === 'perfect' && termOf(c) === term)
      expect(perfect, term).toHaveLength(1)
      expect(perfect[0]?.answer.split(' '), term).toHaveLength(1)
    }
    // a participle of two words is still asked without its auxiliary
    expect(all.filter((c) => c.kind === 'perfect' && termOf(c) === 'leer stehen').map((c) => c.answer)).toEqual(['leer gestanden'])
  })

  it('does not ask a plural German writes in two ways, one unchanged after a number, or one hardly ever said', () => {
    const plurals = asked('plural')
    for (const term of ['Junge', 'Ding', 'Laden', 'Creme', 'Sonnencreme', 'Krankenwagen', 'Lastwagen', 'Waggon', 'Lager', 'Motor', 'Picknick', 'Briefkasten', 'Stück', 'Grad', 'Paar', 'Bier', 'Kaffee', 'Tee', 'Mittwoch', 'Montag', 'Sonntag', 'Streik', 'Passwort', 'Herkunft', 'Verbrauch', 'Frühstück', 'Verdacht', 'Flucht', 'Inflation', 'Nachfrage', 'Gedächtnis', 'Abitur', 'Teilnahme', 'Suche', 'Dauer', 'Service', 'Verständnis', 'Einigung', 'Prozent', 'Bevölkerung', 'Einwanderung', 'Politik', 'Integration', 'Gleichberechtigung', 'Gerechtigkeit', 'Toleranz', 'Gewalt', 'Würde', 'Frieden', 'Kunst', 'Literatur', 'Applaus', 'Ehrgeiz', 'Genugtuung', 'Einarbeitung', 'Beförderung', 'Fachkräftemangel', 'Kurzarbeit', 'Homeoffice', 'Gleitzeit', 'Aufwand', 'Labor', 'Zusammenarbeit', 'Schwerkraft', 'Raumfahrt', 'Glaubwürdigkeit', 'Öffentlichkeit', 'Berichterstattung', 'Abonnement', 'Umfang', 'Wohlstand', 'Kaufkraft', 'Gefälle', 'Konjunktur', 'Förderung', 'Einführung', 'Abschaffung', 'Leitzins', 'Nervosität', 'Schwindel', 'Müdigkeit', 'Ohnmacht', 'Erholung', 'Ausgleich', 'Achtsamkeit', 'Vorsorge', 'Einverständnis', 'Bundestag', 'Handhabung', 'Infrastruktur', 'Zubehör', 'Schadsoftware', 'Wohnraum', 'Stadtplanung', 'Nutzung', 'Stadtrand', 'Lebensqualität', 'Zuzug', 'Eigenbedarf', 'Kinderwagen', 'Nachlass', 'Vorwort', 'Einweihung', 'Acker', 'Hochwasser', 'Stereotyp', 'Komma', 'Lexikon', 'Kulturschock', 'Zugehörigkeit', 'Umgangston', 'Erlaubnis', 'Wiedervereinigung', 'Herrschaft', 'Fazit', 'Überblick', 'Abschied', 'Gewissen']) expect(plurals.has(term), term).toBe(false)
    // A second plural the dictionaries mark rare or poetic (`Munde`) does not count, nor does the form after a number when the article is written (`die Gläser`).
    for (const term of ['Hund', 'Mund', 'Glas']) expect(plurals.has(term), term).toBe(true)
  })

  it('does not ask a comparative with a second form as right (`sauberer`, `saubrer`), and asks one whose second form no dictionary lists', () => {
    const comparatives = asked('comparative')
    for (const term of ['sauber', 'lecker', 'sicher', 'bitter']) expect(comparatives.has(term), term).toBe(false)
    for (const term of ['klein', 'trocken', 'wenig']) expect(comparatives.has(term), term).toBe(true)
  })

  it('does not ask a comparative the dictionary marks rare (`bereiter`)', () => {
    for (const term of ['bereit', 'erleichtert', 'anonym', 'machbar', 'freiwillig', 'unerklärlich', 'wörtlich', 'geheim', 'unschuldig']) expect(asked('comparative').has(term), term).toBe(false)
  })

  it('asks the comparative of an adjective with two superlatives (`am genauesten`, `am genausten`) and writes neither', () => {
    for (const term of ['genau', 'ungenau', 'unerwartet', 'gezielt']) {
      const card = all.find((c) => c.kind === 'comparative' && termOf(c) === term)
      expect(card?.explanation, term).toBe(`Comparativo di «${term}».`)
    }
    expect(all.find((c) => c.kind === 'comparative' && termOf(c) === 'klein')?.explanation).toBe('Il superlativo è «am kleinsten».')
  })

  it('does not ask the plural of a noun whose meaning says it is nearly always singular', () => {
    const singular = all.filter((c) => c.kind === 'plural' && (stored.get(c.itemId) ?? '').includes('quasi sempre al singolare'))
    expect(singular.map(termOf)).toEqual([])
  })

  it('does not ask the past of a verb with two (`sendete`, `sandte`; `wendete`, `wandte`; `wendete an`, `wandte an`; `wendete ein`, `wandte ein`)', () => {
    for (const term of ['senden', 'wenden', 'anwenden', 'einwenden']) {
      expect(asked('perfect').has(term), term).toBe(false)
      expect(asked('preterite').has(term), term).toBe(false)
    }
  })

  it('asks only for text that is written in the content', () => {
    for (const card of all) {
      const item = stored.get(card.itemId) ?? ''
      for (const word of card.answer.split(' ')) expect(item, card.id).toContain(word)
    }
  })

  it('has one gap in each prompt, and the whole text is the prompt with the answer in it', () => {
    for (const card of all) {
      expect(card.prompt.split('___'), card.id).toHaveLength(2)
      expect(card.full.startsWith(card.prompt.replace('___', card.answer)), card.id).toBe(true)
    }
  })

  it('never shows the answer in the hint, but for a form that is the verb itself (`hat bekommen`)', () => {
    for (const card of all) {
      const asked = card.answer.split(' ').at(-1) ?? ''
      const isTheWord = (stored.get(card.itemId) ?? '').includes(`"term":"${asked}"`)
      if (!isTheWord) expect(card.hint.split(/[^\p{L}]+/u), card.id).not.toContain(asked)
    }
  })
})
