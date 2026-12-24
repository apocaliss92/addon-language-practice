import { describe, expect, it } from 'vitest'
import type { LessonItem } from '../../content-schema.js'
import { translate } from '../../../rn-app/model/__tests__/make.js'
import { otherSentences } from '../course-sentences.js'
import { levelWith, says, verb, wholeCourse } from './course.js'

const noun = (id: string, term: string, examples: readonly string[], plural?: string): LessonItem => ({ id, kind: 'word', pos: 'noun', term, gender: 'masculine', meaning: 'm', level: 'A1', examples: examples.map((text) => says(text)), ...(plural === undefined ? {} : { plural }) })
const textsOf = (item: LessonItem, others: readonly LessonItem[], shown: string | null = item.examples[0]?.text ?? null, most = 2): readonly string[] => otherSentences(item, [levelWith([item, ...others])], shown, most).map((s) => s.text)

describe('other sentences of the course with a word', () => {
  it('are never the one the card already shows, however it is punctuated, and come with their translation', () => {
    const hund = noun('hund', 'Hund', ['Der Hund schläft.'], 'Hunde')
    const level = levelWith([hund, noun('katze', 'Katze', ['Der Hund schläft!', 'Ich habe zwei Hunde.'])])
    expect(otherSentences(hund, [level], 'Der Hund schläft.', 2)).toEqual([says('Ich habe zwei Hunde.')])
  })

  it('takes its own examples first, and two at most when two are asked', () => {
    const hund = noun('hund', 'Hund', ['Der Hund schläft.', 'Mein Hund ist alt.'])
    expect(textsOf(hund, [noun('katze', 'Katze', ['Ein Hund bellt.', 'Kein Hund ist hier.'])])).toEqual(['Mein Hund ist alt.', 'Ein Hund bellt.'])
  })

  it('takes an exercise written for the word, and never the word alone', () => {
    const hund = noun('hund', 'Hund', ['Der Hund schläft.'])
    const alone = { ...translate('t1', 'cane', ['Hund']), items: ['hund'] }
    const said = { ...translate('t2', 'Il cane mangia.', ['Der Hund isst.']), items: ['hund'] }
    expect(otherSentences(hund, [levelWith([hund], [alone, said])], 'Der Hund schläft.', 2)).toEqual([{ text: 'Der Hund isst.', translation: 'Il cane mangia.' }])
  })

  it('is the very word, not one that has it inside or a verb form that may be another verb', () => {
    expect(textsOf(noun('hund', 'Hund', ['Der Hund schläft.']), [noun('huette', 'Hundehütte', ['Die Hundehütte ist rot.'])])).toEqual([])
    const machen = verb('machen', 'machen', undefined, 'accusative', [says('Wir machen Sport.')])
    expect(textsOf(machen, [noun('tuer', 'Tür', ['Er macht die Tür auf.', 'Wir wollen das machen.'])])).toEqual(['Wir wollen das machen.'])
  })

  it('leaves out a form two items share: it may be the other sense', () => {
    const one = verb('haengen-an', 'hängen', undefined, 'dative', [says('Das Bild hängt an der Wand.')])
    const two = verb('haengen-auf', 'hängen', undefined, 'accusative', [says('Wir hängen das Bild an die Wand.')])
    expect(textsOf(one, [two])).toEqual([])
  })

  it('finds two for most words of the published course', () => {
    const modules = wholeCourse()
    const items = modules.flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((l) => l.items))).filter((_, i) => i % 20 === 0)
    const found = items.map((item) => otherSentences(item, modules, item.examples[0]?.text ?? null, 2).length)
    expect(found.filter((n) => n > 0).length / items.length).toBeGreaterThan(0.7)
  })
})
