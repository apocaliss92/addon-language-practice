import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { languageRoutes } from '../routes.js'
import { createDictionary } from '../dictionary/service.js'
import { falseFriendsOf } from '../dictionary/false-friends.js'
import { openPack, type PackHandle } from '../dictionary/pack.js'
import { K } from '../../dictionary-build/__tests__/wikdict-fixture.js'
import { installedWithBadRow, packDir, sampleContent } from '../dictionary/__tests__/fixture.js'
import { openInstalledPacks } from '../dictionary/install.js'
import { FalseFriendsReplySchema, SearchReplySchema, SourcesReplySchema, WordReplySchema } from '../../shared/dictionary/schema.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import { PackStatusSchema } from '../../shared/dictionary/download.js'
import { CALLER_IS_ADMIN_HEADER, CALLER_USER_ID_HEADER } from '@dominevo/types'
import { emptyProgress } from '../../shared/progress.js'
import { ackOf } from '../../shared/progress-ops.js'

let server: Server | undefined
/** What was asked of the pack download, in order. */
const asked: string[] = []
const open: PackHandle[] = []
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = undefined
  asked.length = 0
  for (const pack of open.splice(0)) pack.close()
})

async function start(withPack: boolean): Promise<string> {
  const content = sampleContent()
  const pack = withPack ? openPack(join(packDir(), 'de-it.sqlite')) : null
  if (pack !== null) open.push(pack)
  const dictionary = createDictionary({ content, packs: { get: (head, target) => (head === 'de' && target === 'it' ? pack : null), state: (head, target) => (head === 'de' && target === 'it' && pack !== null ? 'ready' : 'absent') }, falseFriends: falseFriendsOf })
  const handler = languageRoutes({
    content,
    store: { get: async () => null, apply: async () => ackOf(emptyProgress('it-de', new Date(0)), 0), getChoice: async () => null, setChoice: async () => undefined },
    extra: { run: async () => ({ ok: false, reason: 'no-model' }) },
    dictionary: {
      search: dictionary.search,
      word: dictionary.word,
      falseFriends: dictionary.falseFriends,
      sources: () => ({ sources: [...DICTIONARY_SOURCES], packs: pack === null ? [] : [{ source: 'wikdict', head: pack.head, target: pack.target, sourceDate: pack.sourceDate, entries: 1 }] }),
      pack: {
        status: (pair) => ({ pair, installed: withPack, update: false, job: { kind: 'idle' } }),
        ask: (pair, action) => {
          asked.push(`${pair} ${action}`)
          return { pair, installed: withPack, update: false, job: action === 'offer' ? { kind: 'looking' } : { kind: 'idle' } }
        },
      },
    },
  })
  server = createServer((req, res) => void handler(req, res))
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return `http://127.0.0.1:${address.port}`
}

describe('dictionary routes', () => {
  it('searches in the language typed, with a reply the shared schema reads', async () => {
    const url = await start(true)
    const res = await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=${encodeURIComponent('fährt')}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const reply = SearchReplySchema.parse(await res.json())
    expect(reply.hits.map((hit) => `${hit.id} ${hit.match}`)).toEqual([`${K.fahren} form`, `${K.fahrt} accent`])
    expect(reply.full).toBe(true)
    expect(reply.inflected).toBe(true)
  })

  it('pages a search', async () => {
    const url = await start(true)
    const first = SearchReplySchema.parse(await (await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=fah&limit=1`)).json())
    expect(first.nextOffset).toBe(1)
    const second = SearchReplySchema.parse(await (await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=fah&limit=1&offset=1`)).json())
    expect(second.hits.map((hit) => hit.id)).toEqual([K.fahrt])
  })

  it('refuses a search it cannot read', async () => {
    const url = await start(true)
    for (const query of ['pair=it-de&lang=de', 'pair=it-de&lang=en&q=dog', 'pair=it-de&lang=de&q=a&limit=500', `pair=it-de&lang=de&q=${'x'.repeat(65)}`, 'pair=..%2F&lang=de&q=a']) {
      const res = await fetch(`${url}/dictionary/search?${query}`)
      expect(res.status, query).toBe(400)
    }
  })

  it('answers the page of a word, ours or the dictionary one, and says when there is none', async () => {
    const url = await start(true)
    const ours = WordReplySchema.parse(await (await fetch(`${url}/dictionary/word?pair=it-de&id=hund`)).json())
    expect(ours).toMatchObject({ found: true, word: { source: 'own', level: 'A1' } })
    const theirs = WordReplySchema.parse(await (await fetch(`${url}/dictionary/word?pair=it-de&id=${K.fahren}`)).json())
    expect(theirs).toMatchObject({ found: true, word: { source: 'wikdict', head: 'fahren' } })
    const none = await fetch(`${url}/dictionary/word?pair=it-de&id=wd.de.nirgendwo.0000001`)
    expect(none.status).toBe(200)
    expect(WordReplySchema.parse(await none.json())).toEqual({ found: false, full: true, pack: 'ready' })
    expect((await fetch(`${url}/dictionary/word?pair=it-de&id=${encodeURIComponent("x' OR 1=1")}`)).status).toBe(400)
    expect((await fetch(`${url}/dictionary/word?pair=it-de`)).status).toBe(400)
  })

  it('with no pack, our words answer and the reply says the dictionary is not installed', async () => {
    const url = await start(false)
    const reply = SearchReplySchema.parse(await (await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=hund`)).json())
    expect(reply.hits.map((hit) => hit.id)).toEqual(['hund'])
    expect(reply.full).toBe(false)
    expect(SearchReplySchema.parse(await (await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=fahren`)).json())).toEqual({ hits: [], nextOffset: null, full: false, pack: 'absent', inflected: false })
  })

  it('lists the false friends of a pair, and none for a pair without a list', async () => {
    const url = await start(false)
    const list = FalseFriendsReplySchema.parse(await (await fetch(`${url}/dictionary/false-friends?pair=it-de`)).json())
    // No pack here and kalt is not a word of the sample course: the entry says no page exists for it.
    expect(list.entries.find((entry) => entry.id === 'kalt-caldo')).toMatchObject({ word: 'kalt', looksLike: 'caldo', means: 'freddo', wordId: null })
    expect(list.entries.find((entry) => entry.id === 'karte-carta')?.note).toEqual({ it: expect.stringContaining('Papier'), en: expect.stringContaining('Papier') })
    expect(FalseFriendsReplySchema.parse(await (await fetch(`${url}/dictionary/false-friends?pair=en-it`)).json())).toEqual({ entries: [] })
    expect((await fetch(`${url}/dictionary/false-friends`)).status).toBe(400)
  })

  it('gives the sources page its credit, licence and the date of the files', async () => {
    const url = await start(true)
    const reply = SourcesReplySchema.parse(await (await fetch(`${url}/dictionary/sources`)).json())
    expect(reply.sources[0]).toMatchObject({ id: 'wikdict', licence: 'CC BY-SA 4.0', originLinks: [{ name: 'Wiktionary', url: 'https://www.wiktionary.org' }, { name: 'DBnary', url: 'https://kaiko.getalp.org/about-dbnary/' }] })
    expect(reply.packs[0]).toMatchObject({ head: 'de', target: 'it', sourceDate: '2026-11-25' })
  })

  it('tells the state of the pack download to anyone, and takes a request for it only from a signed-in person', async () => {
    const url = await start(false)
    expect(PackStatusSchema.parse(await (await fetch(`${url}/dictionary/pack?pair=it-de`)).json())).toEqual({ pair: 'it-de', installed: false, update: false, job: { kind: 'idle' }, canRemove: false })
    expect((await fetch(`${url}/dictionary/pack`)).status).toBe(400)
    const post = (body: unknown, headers: Record<string, string> = { [CALLER_USER_ID_HEADER]: 'u1' }): Promise<Response> => fetch(`${url}/dictionary/pack`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    expect((await post({ pair: 'it-de', action: 'offer' }, {})).status).toBe(401)
    expect((await post({ pair: 'it-de', action: 'erase' })).status).toBe(400)
    expect((await post({ pair: 'it-it', action: 'offer' })).status).toBe(400)
    expect(asked).toEqual([])
    expect(PackStatusSchema.parse(await (await post({ pair: 'it-de', action: 'offer' })).json()).job).toEqual({ kind: 'looking' })
    expect(asked).toEqual(['it-de offer'])
  })

  it('lets only an administrator remove the packs, and tells each caller whether they may', async () => {
    const url = await start(true)
    const as = (admin: string | null): Record<string, string> => ({ 'content-type': 'application/json', [CALLER_USER_ID_HEADER]: 'u1', ...(admin === null ? {} : { [CALLER_IS_ADMIN_HEADER]: admin }) })
    const post = (action: string, admin: string | null): Promise<Response> => fetch(`${url}/dictionary/pack`, { method: 'POST', headers: as(admin), body: JSON.stringify({ pair: 'it-de', action }) })
    const read = async (admin: string | null): Promise<boolean> => PackStatusSchema.parse(await (await fetch(`${url}/dictionary/pack?pair=it-de`, { headers: as(admin) })).json()).canRemove
    expect([await read(null), await read('0'), await read('true'), await read('1')]).toEqual([false, false, false, true])

    // A learner, and a caller the hub said nothing about: refused before the packs are touched.
    for (const admin of [null, '0']) {
      const refused = await post('remove', admin)
      expect(refused.status).toBe(403)
      expect(await refused.json()).toEqual({ error: 'administrator-only' })
    }
    expect(asked).toEqual([])
    // A learner still starts a download, and is told again that removing is not theirs.
    expect(PackStatusSchema.parse(await (await post('offer', '0')).json())).toMatchObject({ job: { kind: 'looking' }, canRemove: false })
    expect(PackStatusSchema.parse(await (await post('remove', '1')).json())).toMatchObject({ job: { kind: 'idle' }, canRemove: true })
    expect(asked).toEqual(['it-de offer', 'it-de remove'])
  })

  it('answers nothing else under dictionary, and only to GET', async () => {
    const url = await start(true)
    expect((await fetch(`${url}/dictionary/nope`)).status).toBe(404)
    expect((await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=a`, { method: 'POST' })).status).toBe(404)
  })

  it('a damaged pack is a 200 that says so, on the search that finds the damage and on the ones after it, never a 500', async () => {
    const warnings: string[] = []
    const packs = await openInstalledPacks(installedWithBadRow(), { info: () => undefined, warn: (message) => warnings.push(message) })
    const dictionary = createDictionary({ content: sampleContent(), packs, falseFriends: falseFriendsOf })
    const handler = languageRoutes({
      content: sampleContent(),
      store: { get: async () => null, apply: async () => ackOf(emptyProgress('it-de', new Date(0)), 0), getChoice: async () => null, setChoice: async () => undefined },
      extra: { run: async () => ({ ok: false, reason: 'no-model' }) },
      dictionary: { search: dictionary.search, word: dictionary.word, falseFriends: () => [], sources: () => packs.sources(), pack: { status: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }), ask: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }) } },
    })
    server = createServer((req, res) => void handler(req, res))
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('no port')
    const url = `http://127.0.0.1:${address.port}`
    for (const q of ['Fahrt', 'Fahrt', 'machen']) {
      const res = await fetch(`${url}/dictionary/search?pair=it-de&lang=de&q=${q}`)
      expect(res.status).toBe(200)
      expect(SearchReplySchema.parse(await res.json())).toMatchObject({ full: false, pack: 'damaged' })
    }
    const page = await fetch(`${url}/dictionary/word?pair=it-de&id=${K.fahrt}`)
    expect(page.status).toBe(200)
    expect(WordReplySchema.parse(await page.json())).toEqual({ found: false, full: false, pack: 'damaged' })
    expect(SourcesReplySchema.parse(await (await fetch(`${url}/dictionary/sources`)).json()).packs).toEqual([])
    expect(warnings).toHaveLength(1)
  })
})
