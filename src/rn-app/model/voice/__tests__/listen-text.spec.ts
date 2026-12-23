import { describe, expect, it } from 'vitest'
import type { Item } from '../../../../shared/content-schema.js'
import * as make from '../../__tests__/make.js'
import { answerSpeechOf, itemSpeechOf, promptSpeechOf, type ItemLookup } from '../listen-text.js'

const noun: Item = { id: 'haus', kind: 'word', pos: 'noun', term: 'Haus', meaning: 'casa', level: 'A1', gender: 'neuter', plural: 'Häuser', examples: [{ text: 'Das Haus ist alt.', translation: 'La casa è vecchia.' }] }

const none: ItemLookup = () => undefined
const known: ItemLookup = (id) => (id === 'haus' ? noun : undefined)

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
    expect(answerSpeechOf(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']), 'de', none)).toBe('Ich fahre mit dem Zug.')
    expect(answerSpeechOf(make.translate('t', 'Buongiorno', ['Guten Morgen']), 'de', none)).toBe('Guten Morgen')
    expect(answerSpeechOf(make.reorder('o', 'Vado a casa', ['Hause', 'Ich', 'gehe', 'nach'], ['Ich', 'gehe', 'nach', 'Hause']), 'de', none)).toBe('Ich gehe nach Hause')
  })
  it('is the noun with the article of its gender', () => {
    expect(answerSpeechOf(make.gender('g', 'Haus', 'neuter'), 'de', none)).toBe('das Haus')
    expect(answerSpeechOf(make.gender('g', 'Haus', 'neuter'), 'en', none)).toBe('Haus')
  })
  it('is the right option of a choice when it is a form of an item the exercise tests', () => {
    const asks = (options: string[], answer: number, items: string[] = ['haus']): string | null => answerSpeechOf(make.choice('c', 'Come si dice «casa»?', options, answer, items), 'de', known)
    expect(asks(['Haus', 'Zug'], 0)).toBe('Haus')
    expect(asks(['der Zug', 'das Haus'], 1)).toBe('das Haus')
    expect(asks(['Häuser', 'Hause'], 0)).toBe('Häuser')
    expect(asks(['die Häuser', 'die Hause'], 0)).toBe('die Häuser')
  })
  it('is nothing for a choice whose data cannot say the option is in the learned language', () => {
    const choice = (prompt: string, options: string[], answer: number, items: string[]): ReturnType<typeof make.choice> => make.choice('c', prompt, options, answer, items)
    // The right option is the meaning, in the learner's language.
    expect(answerSpeechOf(choice('Was bedeutet «Haus»?', ['casa', 'treno'], 0, ['haus']), 'de', known)).toBeNull()
    // No item named, or an item this phone does not hold: never guessed from the letters.
    expect(answerSpeechOf(choice('Come si dice «casa»?', ['Haus', 'Zug'], 0, []), 'de', known)).toBeNull()
    expect(answerSpeechOf(choice('Come si dice «casa»?', ['Haus', 'Zug'], 0, ['haus']), 'de', none)).toBeNull()
  })
  it('reads the right option exactly as written when the exercise says its options are in the learned language', () => {
    expect(answerSpeechOf(make.choice('c', 'Il medico mi visita.', ['Der Arzt untersucht mich.', 'Der Arzt untersuchen mich.'], 0, [], 'learned'), 'de', none)).toBe('Der Arzt untersucht mich.')
    // A blank in a prompt that also carries a question in the known language: the option, never the prompt.
    expect(answerSpeechOf(make.choice('b', 'Ich trage ___ Mantel. Quale forma?', ['ein', 'einen'], 1, [], 'learned'), 'de', none)).toBe('einen')
  })

  it('reads nothing when the exercise says its options are in the known language or in neither', () => {
    const asks = (optionsIn?: 'known' | 'neither'): string | null => answerSpeechOf(make.choice('c', 'Come si dice «casa»?', ['Haus', 'Zug'], 0, ['haus'], optionsIn), 'de', known)
    expect(asks()).toBe('Haus')
    expect(asks('known')).toBeNull()
    expect(asks('neither')).toBeNull()
  })

  it('never reads the prompt of a choice written before the field, blank or not: it may carry the known language', () => {
    expect(answerSpeechOf(make.choice('c', 'Ich trage ___ Mantel. Quale forma?', ['ein', 'einen'], 1), 'de', none)).toBeNull()
    expect(answerSpeechOf(make.choice('c', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1), 'de', none)).toBeNull()
  })
  it('is nothing for pairs (each word has its own button) and for what is already playable', () => {
    expect(answerSpeechOf(make.match('m', [['rot', 'rosso'], ['gelb', 'giallo'], ['grau', 'grigio']]), 'de', none)).toBeNull()
    expect(answerSpeechOf(make.listening('l', 'Guten Abend!', ['Buonasera!', 'Ciao!'], 0), 'de', none)).toBeNull()
    expect(answerSpeechOf(make.idiomMeaning('i', 'Da steppt der Bär', ['festa', 'pioggia'], 0), 'de', none)).toBeNull()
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
