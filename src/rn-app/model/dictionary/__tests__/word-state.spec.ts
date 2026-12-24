import { describe, expect, it } from 'vitest'
import type { FalseFriend, WordPage } from '../../../../shared/dictionary/schema.js'
import { addDictionaryWord, addWords, emptyProgress, removeDictionaryWord } from '../../../../shared/progress.js'
import { MAX_REVIEW_WORDS } from '../../../../shared/dictionary/review-words.js'
import { addToReview, falseFriendOf, filterFriends, isHitInReview, formLinesOf, friendsText, phonePage, reviewStateOf, storedFriendsOf, warningOf } from '../word-state.js'
import { phoneWords, studiedWords } from '../search.js'

const THEN = new Date('2030-03-09T08:00:00Z')
const NOW = new Date('2030-03-10T12:00:00Z')
const ID = 'wd.de.fahren.0000001'

const page = (over: Partial<WordPage>): WordPage => ({ id: ID, source: 'wikdict', lang: 'de', head: 'fahren', pos: 'verb', genders: [], forms: {}, senses: [{ gloss: null, translations: ['andare', 'guidare'] }], item: null, level: null, examples: [], reviewKeys: [`${ID}:recognise`], reviewWord: { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' }, more: [], idioms: [], falseFriend: null, credit: 'wikdict', ...over })
const fresh = emptyProgress('it-de', THEN)

describe('what the word page offers for the review', () => {
  it('offers to add a dictionary word the hub gives a card for', () => {
    expect(reviewStateOf(page({}), fresh)).toEqual({ kind: 'add', word: { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' } })
  })

  it('offers nothing when the hub gives no card (a word of the known language, a word no longer in use)', () => {
    expect(reviewStateOf(page({ reviewWord: null, reviewKeys: [] }), fresh)).toEqual({ kind: 'none' })
  })

  it('says a dictionary word is in review, and lets it be taken out, once it was added', () => {
    const added = addToReview(fresh, page({}), NOW)
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(reviewStateOf(page({}), added.progress)).toEqual({ kind: 'in', removable: true, strength: 'new' })
    expect(reviewStateOf(page({}), removeDictionaryWord(added.progress, ID, NOW))).toMatchObject({ kind: 'add' })
  })

  it('says one of our words is in review once the learner has its card, and never offers to take it out', () => {
    const own = page({ id: 'hund', source: 'own', head: 'Hund', reviewWord: null, reviewKeys: ['hund:recognise'] })
    expect(reviewStateOf(own, fresh)).toEqual({ kind: 'none' })
    expect(reviewStateOf(own, addWords(fresh, [{ id: 'hund:recognise' }], THEN))).toEqual({ kind: 'in', removable: false, strength: 'new' })
  })

  it('refuses a word past the bound and says why, and a page with no card', () => {
    let full = fresh
    for (let i = 0; i < MAX_REVIEW_WORDS; i += 1) {
      const next = addDictionaryWord(full, `wd.de.w${i}.${String(i).padStart(7, '0')}`, { term: `w${i}`, meaning: 'm' }, THEN)
      if (!next.ok) throw new Error('refused early')
      full = next.progress
    }
    expect(addToReview(full, page({}), NOW)).toEqual({ ok: false, reason: 'full' })
    expect(addToReview(fresh, page({ reviewWord: null }), NOW)).toEqual({ ok: false, reason: 'no-card' })
  })
})

describe('the false friend of a word', () => {
  const kalt: FalseFriend = { id: 'kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm, heiß' }
  const doubtful: FalseFriend = { id: 'firma', word: 'Firma', looksLike: 'firma', means: 'ditta', said: 'Unterschrift', doubt: true, note: { it: 'In banca «Firma» è anche la ragione sociale.', en: 'At a bank «Firma» is also the company name.' } }

  it('is found by the word of the learned language, capitals and accents aside, and by nothing else', () => {
    expect(falseFriendOf([kalt, doubtful], 'Kalt')).toBe(kalt)
    expect(falseFriendOf([kalt, doubtful], 'firma')).toBe(doubtful)
    expect(falseFriendOf([kalt, doubtful], 'caldo')).toBeNull()
    expect(falseFriendOf([], 'kalt')).toBeNull()
  })

  it('a doubtful one carries its note, a certain one none', () => {
    expect(warningOf(kalt, 'it')).toEqual({ word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm, heiß', note: null })
    expect(warningOf({ ...doubtful, doubt: false }, 'it').note).toBeNull()
  })

  it('the note is read in the language of the screen, in English for a language it is not written in', () => {
    expect(warningOf(doubtful, 'it').note).toBe('In banca «Firma» è anche la ragione sociale.')
    expect(warningOf(doubtful, 'en').note).toBe('At a bank «Firma» is also the company name.')
    expect(warningOf(doubtful, 'fr').note).toBe('At a bank «Firma» is also the company name.')
  })
})

describe('the false friends kept on the phone', () => {
  const kalt = { id: 'kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm, heiß', wordId: 'kalt' }
  it('are read back for the pair they were kept for, and for no other', () => {
    expect(storedFriendsOf(friendsText('it-de', [kalt]), 'it-de')).toEqual([kalt])
    expect(storedFriendsOf(friendsText('it-de', [kalt]), 'en-it')).toBeNull()
  })
  it('a value that cannot be read is no list, never a thrown error', () => {
    expect(storedFriendsOf(null, 'it-de')).toBeNull()
    expect(storedFriendsOf('{', 'it-de')).toBeNull()
    expect(storedFriendsOf(JSON.stringify({ pair: 'it-de', entries: [{ word: 'kalt' }] }), 'it-de')).toBeNull()
  })
})

describe('the forms of a word', () => {
  it('are listed in a fixed order, only the ones the entry has', () => {
    expect(formLinesOf({ participle: 'gefahren', present: 'fährt', preterite: 'fuhr' })).toEqual([{ key: 'present', value: 'fährt' }, { key: 'preterite', value: 'fuhr' }, { key: 'participle', value: 'gefahren' }])
    expect(formLinesOf({})).toEqual([])
  })
})

describe('a word page from the phone alone', () => {
  const added = addDictionaryWord(fresh, ID, { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' }, THEN)
  if (!added.ok) throw new Error('refused')
  const words = phoneWords([{ id: 'hund', term: 'Hund', meaning: 'cane', pos: 'noun', gender: 'masculine', level: 'A1' }], added.progress, 'de')

  it('shows a dictionary word in review with what the progress keeps, so it can still be taken out', () => {
    const local = phonePage(words, ID)
    expect(local).toMatchObject({ id: ID, head: 'fahren', lang: 'de', senses: [{ translations: ['andare, guidare'] }], reviewWord: { term: 'fahren', meaning: 'andare, guidare' }, credit: null })
    expect(local === null ? null : reviewStateOf(local, added.progress)).toMatchObject({ kind: 'in', removable: true })
  })

  it('shows one of our words from the lessons, and nothing for a word the phone does not hold', () => {
    expect(phonePage(words, 'hund')).toMatchObject({ id: 'hund', source: 'own', head: 'Hund', genders: ['masculine'], level: 'A1', reviewWord: null, reviewKeys: ['hund:recognise'] })
    expect(phonePage(words, 'wd.de.gehen.0000009')).toBeNull()
  })
})

describe('what a list says about the review and the false friends', () => {
  const friends: readonly FalseFriend[] = [
    { id: 'ff.kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm' },
    { id: 'ff.kamera', word: 'Kamera', looksLike: 'camera', means: 'macchina fotografica', said: 'Zimmer' },
  ]

  it('a dictionary hit is in review only once it was added, and not after it was taken out', () => {
    const hit = { id: ID, source: 'wikdict', head: 'fahren' }
    expect(isHitInReview(fresh, hit)).toBe(false)
    const added = addToReview(fresh, page({}), NOW)
    if (!added.ok) throw new Error('not added')
    expect(isHitInReview(added.progress, hit)).toBe(true)
    expect(isHitInReview(removeDictionaryWord(added.progress, ID, NOW), hit)).toBe(false)
  })

  it('the studied words leave out a lesson word with no card and keep the dictionary words in review', () => {
    const added = addToReview(fresh, page({}), NOW)
    if (!added.ok) throw new Error('not added')
    const words = phoneWords([{ id: 'hund', term: 'Hund', meaning: 'cane', pos: 'noun', gender: 'masculine', level: 'A1' }], added.progress, 'de')
    expect(studiedWords(words, added.progress).map((w) => w.id)).toEqual([ID])
  })

  it('the false friends are filtered by word, look-alike or meaning, accents aside, and all are kept when nothing is typed', () => {
    expect(filterFriends(friends, '')).toHaveLength(2)
    expect(filterFriends(friends, 'CAMERA').map((f) => f.id)).toEqual(['ff.kamera'])
    expect(filterFriends(friends, 'fredd').map((f) => f.id)).toEqual(['ff.kalt'])
    expect(filterFriends(friends, 'zimmer')).toEqual([])
  })
})
