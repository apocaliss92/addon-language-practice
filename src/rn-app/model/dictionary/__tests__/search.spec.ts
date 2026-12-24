import { describe, expect, it } from 'vitest'
import type { SearchHit, SearchReply } from '../../../../shared/dictionary/schema.js'
import { addDictionaryWord, emptyProgress } from '../../../../shared/progress.js'
import { createSearchRunner, emptyReasonOf, normaliseQuery, phoneWords, searchPhone, SEARCH_DELAY_MS, type SearchRequest, type SearchState } from '../search.js'

const hit = (id: string, head: string): SearchHit => ({ id, source: 'wikdict', lang: 'de', head, pos: 'verb', genders: [], gloss: 'x', level: null, match: 'exact' })
const reply = (hits: readonly SearchHit[], nextOffset: number | null = null): SearchReply => ({ hits: [...hits], nextOffset, full: true, pack: 'ready', inflected: true })
const ask = (q: string): SearchRequest => ({ pair: 'it-de', lang: 'de', q })

interface Pending {
  readonly request: SearchRequest
  readonly offset: number
  readonly resolve: (reply: SearchReply) => void
  readonly reject: (error: Error) => void
}

function world() {
  const states: SearchState[] = []
  const calls: Pending[] = []
  const timers = new Map<number, { readonly run: () => void; readonly ms: number }>()
  let next = 0
  const runner = createSearchRunner({
    search: (request, offset) => new Promise<SearchReply>((resolve, reject) => calls.push({ request, offset, resolve, reject })),
    refused: (error) => error instanceof Error && error.message === 'refused',
    delayMs: SEARCH_DELAY_MS,
    setTimer: (run, ms) => {
      next += 1
      timers.set(next, { run, ms })
      return next
    },
    clearTimer: (id) => void timers.delete(id),
    publish: (state) => states.push(state),
  })
  const elapse = (): void => {
    const due = [...timers.entries()]
    timers.clear()
    for (const [, timer] of due) timer.run()
  }
  const settle = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
  }
  return { runner, states, calls, timers, elapse, settle, last: () => states.at(-1) }
}

describe('the search asks the hub once the typing has paused', () => {
  it('sends nothing per keystroke: only the last text, after the pause', () => {
    const w = world()
    for (const q of ['f', 'fa', 'fah', 'fahr']) w.runner.ask(ask(q))
    expect(w.calls).toHaveLength(0)
    expect(w.timers.size).toBe(1)
    expect([...w.timers.values()][0]?.ms).toBe(SEARCH_DELAY_MS)
    w.elapse()
    expect(w.calls.map((c) => c.request.q)).toEqual(['fahr'])
    expect(w.last()).toEqual({ kind: 'waiting', request: ask('fahr') })
  })

  it('a late answer never replaces a newer one', async () => {
    const w = world()
    w.runner.ask(ask('fah'))
    w.elapse()
    w.runner.ask(ask('fahren'))
    w.elapse()
    w.calls[1]?.resolve(reply([hit('new', 'fahren')]))
    await w.settle()
    w.calls[0]?.resolve(reply([hit('old', 'Fahne')]))
    await w.settle()
    const last = w.last()
    expect(last?.kind === 'answered' ? last.hits.map((h) => h.id) : last).toEqual(['new'])
  })

  it('a late failure does not hide a newer answer either, and an emptied field drops what was on its way', async () => {
    const w = world()
    w.runner.ask(ask('fah'))
    w.elapse()
    w.runner.ask(ask('fahren'))
    w.elapse()
    w.calls[1]?.resolve(reply([hit('new', 'fahren')]))
    await w.settle()
    w.calls[0]?.reject(new Error('timeout'))
    await w.settle()
    expect(w.last()?.kind).toBe('answered')
    w.runner.ask(ask('x'))
    w.elapse()
    w.runner.ask(null)
    w.calls[2]?.resolve(reply([hit('x', 'x')]))
    await w.settle()
    expect(w.last()).toEqual({ kind: 'idle' })
  })

  it('says so when the hub does not answer, and asks again at once on retry', async () => {
    const w = world()
    w.runner.ask(ask('fahren'))
    w.elapse()
    w.calls[0]?.reject(new Error('network'))
    await w.settle()
    expect(w.last()).toEqual({ kind: 'failed', request: ask('fahren'), why: 'unreachable' })
    w.runner.retry()
    expect(w.calls).toHaveLength(2)
    expect(w.timers.size).toBe(0)
  })

  it('says the hub refused the query, which is not "the hub does not answer", and does not ask the same thing again', async () => {
    const w = world()
    w.runner.ask(ask('fahren'))
    w.elapse()
    w.calls[0]?.reject(new Error('refused'))
    await w.settle()
    expect(w.last()).toEqual({ kind: 'failed', request: ask('fahren'), why: 'refused' })
    w.runner.retry()
    expect(w.calls).toHaveLength(1)
  })

  it('adds the next page to the list, once, and keeps the list when that page fails', async () => {
    const w = world()
    w.runner.ask(ask('fa'))
    w.elapse()
    w.calls[0]?.resolve(reply([hit('a', 'fahren')], 20))
    await w.settle()
    w.runner.more()
    w.runner.more()
    expect(w.calls.map((c) => c.offset)).toEqual([0, 20])
    w.calls[1]?.resolve(reply([hit('a', 'fahren'), hit('b', 'fallen')], null))
    await w.settle()
    const last = w.last()
    expect(last?.kind === 'answered' ? [last.hits.map((h) => h.id), last.nextOffset, last.more] : last).toEqual([['a', 'b'], null, 'idle'])
  })

  it('a page that arrives after the text changed is dropped', async () => {
    const w = world()
    w.runner.ask(ask('fa'))
    w.elapse()
    w.calls[0]?.resolve(reply([hit('a', 'fahren')], 20))
    await w.settle()
    w.runner.more()
    w.runner.ask(ask('gehen'))
    w.calls[1]?.resolve(reply([hit('b', 'fallen')], null))
    await w.settle()
    expect(w.last()).toEqual({ kind: 'waiting', request: ask('gehen') })
  })
})

describe('what an empty answer means', () => {
  it('is "no such word" only when the full dictionary answered and knows inflected forms', () => {
    expect(emptyReasonOf('ready', true)).toBe('no-word')
  })
  it('is "no entry for this form" when the dictionary of that language has no inflected forms', () => {
    expect(emptyReasonOf('ready', false)).toBe('no-form')
  })
  it('names the dictionary that is not installed or cannot be read, whatever it knows of forms', () => {
    expect(emptyReasonOf('absent', false)).toBe('pack-absent')
    expect(emptyReasonOf('absent', true)).toBe('pack-absent')
    expect(emptyReasonOf('damaged', true)).toBe('pack-damaged')
  })
})

describe('the text typed', () => {
  it('is trimmed and cut at what the hub accepts; nothing typed is no search', () => {
    expect(normaliseQuery('  fuhr ')).toBe('fuhr')
    expect(normaliseQuery('   ')).toBeNull()
    expect(normaliseQuery('a'.repeat(100))).toHaveLength(64)
  })
})

describe('the words on the phone answer without the hub', () => {
  const catalog = [
    { id: 'hund', term: 'Hund', meaning: 'cane', pos: 'noun' as const, gender: 'masculine' as const, level: 'A1' as const },
    { id: 'maedchen', term: 'Mädchen', meaning: 'ragazza, bambina', pos: 'noun' as const, gender: 'neuter' as const, level: 'A1' as const },
    { id: 'hundert', term: 'hundert', meaning: 'cento', pos: 'numeral' as const, gender: undefined, level: 'A1' as const },
  ]
  const added = addDictionaryWord(emptyProgress('it-de', new Date('2030-03-09T08:00:00Z')), 'wd.de.fahren.0000001', { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' }, new Date('2030-03-09T08:00:00Z'))
  if (!added.ok) throw new Error('refused')
  const words = phoneWords(catalog, added.progress, 'de')

  it('lists the words of the lessons and the dictionary words in review, each once', () => {
    expect(words.map((w) => w.id)).toEqual(['hund', 'maedchen', 'hundert', 'wd.de.fahren.0000001'])
    expect(words.at(-1)).toMatchObject({ source: 'wikdict', head: 'fahren', gloss: 'andare, guidare', level: null })
  })

  it('finds a word typed in the learned language: the word itself first, then the ones that start with it, accents aside', () => {
    expect(searchPhone(words, 'de', 'de', 'hund').map((h) => [h.id, h.match])).toEqual([['hund', 'exact'], ['hundert', 'prefix']])
    expect(searchPhone(words, 'de', 'de', 'madchen').map((h) => [h.id, h.match])).toEqual([['maedchen', 'accent']])
  })

  it('finds a word by its meaning when the known language is typed, as a word of the learned language', () => {
    expect(searchPhone(words, 'it', 'de', 'bambina').map((h) => [h.id, h.lang])).toEqual([['maedchen', 'de']])
    expect(searchPhone(words, 'it', 'de', 'guid').map((h) => h.id)).toEqual(['wd.de.fahren.0000001'])
    expect(searchPhone(words, 'it', 'de', 'hund')).toEqual([])
  })
})
