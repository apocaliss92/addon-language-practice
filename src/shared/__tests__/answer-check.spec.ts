import { describe, expect, it } from 'vitest'
import { checkChoice, checkReorder, judgeText, normalizeAnswer } from '../answer-check.js'

describe('normalizeAnswer', () => {
  it('ignores case, accents, punctuation and extra spaces', () => {
    expect(normalizeAnswer('  Perché,   NO?! ')).toBe('perche no')
  })

  it('treats curly and straight apostrophes the same and keeps the word break', () => {
    expect(normalizeAnswer("L’amico")).toBe(normalizeAnswer("l'amico"))
    expect(normalizeAnswer("l'amico")).toBe('l amico')
  })

  it('keeps digits and non-latin letters', () => {
    expect(normalizeAnswer('Ich bin 25')).toBe('ich bin 25')
    expect(normalizeAnswer('привет!')).toBe('привет')
  })
})

const it_ = { language: 'it' } as const
const de = { language: 'de' } as const

describe('judgeText: what is graded', () => {
  it('accepts any accepted answer, ignoring case, punctuation and spacing', () => {
    expect(judgeText('Io sono felice.', ['io sono felice', 'sono felice'], it_)).toEqual({ verdict: 'right', note: null })
    expect(judgeText('  sono   felice ', ['io sono felice', 'sono felice'], it_).verdict).toBe('right')
  })

  it('rejects a different word, a different word order and an empty answer', () => {
    expect(judgeText('sono triste', ['sono felice'], it_).verdict).toBe('wrong')
    expect(judgeText('felice sono', ['sono felice'], it_).verdict).toBe('wrong')
    expect(judgeText('   ', ['...'], it_).verdict).toBe('wrong')
  })
})

describe('judgeText: Italian accents', () => {
  it('accepts a missing accent with a note', () => {
    expect(judgeText('cosi', ['così'], it_)).toEqual({ verdict: 'right-note', note: 'accent' })
    expect(judgeText('così', ['così'], it_)).toEqual({ verdict: 'right', note: null })
  })

  it('is strict about accents when the exercise says so (e / è)', () => {
    expect(judgeText('e un libro', ['è un libro'], { language: 'it', strictAccents: true }).verdict).toBe('wrong')
    expect(judgeText('è un libro', ['è un libro'], { language: 'it', strictAccents: true }).verdict).toBe('right')
    expect(judgeText('e un libro', ['è un libro'], it_).verdict).toBe('right-note')
  })
})

describe('judgeText: German umlauts', () => {
  it('accepts ae/oe/ue/ss for ä/ö/ü/ß, with a note', () => {
    expect(judgeText('schoen', ['schön'], de)).toEqual({ verdict: 'right-note', note: 'umlaut' })
    expect(judgeText('Muetter', ['Mütter'], de).verdict).toBe('right-note')
    expect(judgeText('Strasse', ['Straße'], de).verdict).toBe('right-note')
    expect(judgeText('Fuß', ['Fuss'], de).verdict).toBe('right-note')
  })

  it('does not accept a missing umlaut', () => {
    expect(judgeText('schon', ['schön'], de).verdict).toBe('wrong')
    expect(judgeText('Mutter', ['Mütter'], de).verdict).toBe('wrong')
    expect(judgeText('uber', ['über'], de).verdict).toBe('wrong')
  })

  it('leaves words where ue / ss is the real spelling alone', () => {
    expect(judgeText('neue', ['neue'], de)).toEqual({ verdict: 'right', note: null })
    expect(judgeText('dass', ['dass'], de).verdict).toBe('right')
    expect(judgeText('Wasser', ['Wasser'], de).verdict).toBe('right')
    expect(judgeText('Wasser trinken', ['Wasser trinken'], de).verdict).toBe('right')
    expect(judgeText('neü', ['neue'], de).verdict).not.toBe('right')
  })

  it('follows the listed answer when ss and ß are different words', () => {
    expect(judgeText('Masse', ['Maße'], { language: 'de', distinct: ['Masse'] }).verdict).toBe('wrong')
    expect(judgeText('Maße', ['Maße'], { language: 'de', distinct: ['Masse'] }).verdict).toBe('right')
    expect(judgeText('Masse', ['Masse', 'Maße'], { language: 'de', distinct: ['Masse'] }).verdict).toBe('right')
  })
})

describe('judgeText: a German noun written without its capital', () => {
  it('is right, with a note', () => {
    expect(judgeText('haus', ['Haus'], de)).toEqual({ verdict: 'right-note', note: 'capital' })
    expect(judgeText('Das haus', ['Das Haus'], de)).toEqual({ verdict: 'right-note', note: 'capital' })
  })

  it('is plain right when the capital is there, and the first word of a sentence is not a noun check', () => {
    expect(judgeText('Haus', ['Haus'], de)).toEqual({ verdict: 'right', note: null })
    expect(judgeText('das Haus', ['Das Haus'], de)).toEqual({ verdict: 'right', note: null })
    expect(judgeText('ich sehe den Hund', ['Ich sehe den Hund'], de)).toEqual({ verdict: 'right', note: null })
    expect(judgeText('Ich sehe den hund', ['Ich sehe den Hund'], de)).toEqual({ verdict: 'right-note', note: 'capital' })
  })

  it('leaves a missing umlaut note to the umlaut, and other languages alone', () => {
    expect(judgeText('kuehlschrank', ['Kühlschrank'], de)).toEqual({ verdict: 'right-note', note: 'umlaut' })
    expect(judgeText('casa', ['Casa'], it_)).toEqual({ verdict: 'right', note: null })
  })
})

describe('judgeText: almost', () => {
  it('is one edit away on an answer of five letters or more', () => {
    expect(judgeText('bibloteca', ['biblioteca'], it_).verdict).toBe('almost')
    expect(judgeText('Kuehlschrnk', ['Kühlschrank'], de).verdict).toBe('almost')
  })

  it('is wrong for a short answer or two edits', () => {
    expect(judgeText('cas', ['casa'], it_).verdict).toBe('wrong')
    expect(judgeText('bibliotka', ['biblioteca'], it_).verdict).toBe('wrong')
  })

  it('is never almost when the edit changes an ending (another valid form)', () => {
    expect(judgeText('gatti', ['gatto'], it_).verdict).toBe('wrong')
    // The last three letters of an Italian word are its ending: mangiamo / mangiano are two forms of one verb.
    expect(judgeText('mangiano', ['mangiamo'], it_).verdict).toBe('wrong')
    expect(judgeText('parliamo', ['parlino'], it_).verdict).toBe('wrong')
    expect(judgeText('Ich sehe den Hund', ['Ich sehe dem Hund'], de).verdict).toBe('wrong')
    expect(judgeText('mit dem Freunde', ['mit dem Freund'], de).verdict).toBe('wrong')
  })

  it('is never almost when the edit changes a German article', () => {
    expect(judgeText('Ich sehe die Katze', ['Ich sehe das Katze'], de).verdict).toBe('wrong')
    expect(judgeText('Das ist kein Hund', ['Das ist mein Hund'], de).verdict).toBe('wrong')
  })

  it('is never almost when the typo is another form the exercise can show', () => {
    expect(judgeText('Kuehlschrnk', ['Kühlschrank'], { language: 'de', others: ['Kühlschrnk'] }).verdict).toBe('wrong')
    expect(judgeText('bibloteca', ['biblioteca'], { language: 'it', others: ['bibloteca'] }).verdict).toBe('wrong')
  })
})

describe('checkChoice', () => {
  it('is true only for the answer index', () => {
    expect(checkChoice(2, 2)).toBe(true)
    expect(checkChoice(1, 2)).toBe(false)
    expect(checkChoice(null, 0)).toBe(false)
  })
})

describe('checkReorder', () => {
  it('compares the built sentence with the target, leniently', () => {
    expect(checkReorder(['Io', 'bevo', 'acqua'], ['io', 'bevo', 'acqua'])).toBe(true)
    expect(checkReorder(['bevo', 'io', 'acqua'], ['io', 'bevo', 'acqua'])).toBe(false)
  })

  it('needs every word placed', () => {
    expect(checkReorder(['io', 'bevo'], ['io', 'bevo', 'acqua'])).toBe(false)
    expect(checkReorder([], ['io'])).toBe(false)
  })
})
