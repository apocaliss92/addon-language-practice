import { describe, expect, it } from 'vitest'
import type { Item } from '../../../../shared/content-schema.js'
import * as make from '../../__tests__/make.js'
import { answerSpeechOf, itemSpeechOf, promptSpeechOf } from '../listen-text.js'

const noun: Item = { id: 'haus', kind: 'word', pos: 'noun', term: 'Haus', meaning: 'casa', level: 'A1', gender: 'neuter', plural: 'Häuser', examples: [{ text: 'Das Haus ist alt.', translation: 'La casa è vecchia.' }] }

describe('what an exercise lets the learner hear BEFORE the answer', () => {
  it('is the text already on screen when hearing it gives nothing away: the noun of a gender, an idiom, a passage', () => {
    expect(promptSpeechOf(make.gender('g', 'Haus', 'neuter'))).toBe('Haus')
    expect(promptSpeechOf(make.idiomMeaning('i', 'Da steppt der Bär', ['festa', 'pioggia'], 0))).toBe('Da steppt der Bär')
    expect(promptSpeechOf(make.reading('r', 'Anna wohnt in Berlin.', [{ prompt: 'Dove?', options: ['Berlin', 'Rom'], answer: 0 }]))).toBe('Anna wohnt in Berlin.')
  })
  it('is nothing where the sound would be the answer, or where the text mixes both languages', () => {
    expect(promptSpeechOf(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']))).toBeNull()
    expect(promptSpeechOf(make.translate('t', 'Buongiorno', ['Guten Morgen']))).toBeNull()
    expect(promptSpeechOf(make.reorder('o', 'Vado a casa', ['Hause', 'Ich', 'gehe', 'nach'], ['Ich', 'gehe', 'nach', 'Hause']))).toBeNull()
    expect(promptSpeechOf(make.choice('c', 'Ich trage ___ Mantel. Quale forma?', ['ein', 'einen'], 1))).toBeNull()
    expect(promptSpeechOf(make.match('m', [['rot', 'rosso'], ['gelb', 'giallo'], ['grau', 'grigio']]))).toBeNull()
    // These three already have their own player or microphone.
    expect(promptSpeechOf(make.listening('l', 'Guten Abend!', ['Buonasera!', 'Ciao!'], 0))).toBeNull()
    expect(promptSpeechOf(make.dictation('d', 'Guten Abend!', ['Guten Abend!']))).toBeNull()
    expect(promptSpeechOf(make.pronunciation('p', 'Guten Abend!', 'Buonasera!'))).toBeNull()
  })
})

describe('what an exercise lets the learner hear AFTER the answer', () => {
  it('is the right sentence of a fill, a translation and a reorder', () => {
    expect(answerSpeechOf(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']), 'de')).toBe('Ich fahre mit dem Zug.')
    expect(answerSpeechOf(make.translate('t', 'Buongiorno', ['Guten Morgen']), 'de')).toBe('Guten Morgen')
    expect(answerSpeechOf(make.reorder('o', 'Vado a casa', ['Hause', 'Ich', 'gehe', 'nach'], ['Ich', 'gehe', 'nach', 'Hause']), 'de')).toBe('Ich gehe nach Hause')
  })
  it('is the noun with the article of its gender', () => {
    expect(answerSpeechOf(make.gender('g', 'Haus', 'neuter'), 'de')).toBe('das Haus')
    expect(answerSpeechOf(make.gender('g', 'Haus', 'neuter'), 'en')).toBe('Haus')
  })
  it('is nothing for a choice (both languages in one text), for pairs (each word has its own button) and for what is already playable', () => {
    expect(answerSpeechOf(make.choice('c', 'Ich trage ___ Mantel. Quale forma?', ['ein', 'einen'], 1), 'de')).toBeNull()
    expect(answerSpeechOf(make.match('m', [['rot', 'rosso'], ['gelb', 'giallo'], ['grau', 'grigio']]), 'de')).toBeNull()
    expect(answerSpeechOf(make.listening('l', 'Guten Abend!', ['Buonasera!', 'Ciao!'], 0), 'de')).toBeNull()
    expect(answerSpeechOf(make.idiomMeaning('i', 'Da steppt der Bär', ['festa', 'pioggia'], 0), 'de')).toBeNull()
  })
})

describe('what the phone reads for a word', () => {
  it('is the noun with its article, and the text written for the phone when there is one', () => {
    expect(itemSpeechOf(noun, 'de')).toBe('das Haus')
    expect(itemSpeechOf({ ...noun, speech: 'das Haus, die Häuser' }, 'de')).toBe('das Haus, die Häuser')
  })
  it('is a reflexive verb with its pronoun', () => {
    expect(itemSpeechOf({ id: 'v', kind: 'word', pos: 'verb', term: 'ärgern', reflexive: true, meaning: 'arrabbiarsi', level: 'A2', examples: [{ text: 'x', translation: 'y' }] }, 'de')).toBe('sich ärgern')
  })
})
