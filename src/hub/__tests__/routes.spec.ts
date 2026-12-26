import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { NewerDocument } from '../progress-store.js'
import { languageRoutes, type RouteDeps } from '../routes.js'
import { ProgressSchema, emptyProgress } from '../../shared/progress.js'
import { OP_KINDS, ackOf, type ProgressOp } from '../../shared/progress-ops.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'

// The extra lesson is switched off in the app; its route is tested as it is when on (`ai-features.spec.ts` has it off).
vi.mock('../../shared/ai-features.js', () => ({ AI_FEATURES_ENABLED: true }))

const NOW = new Date('2026-03-10T08:00:00.000Z')
const ACK = ackOf(emptyProgress('en-it', NOW), 0)

let server: Server | undefined
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = undefined
})

const choices = new Map<string, string>()
afterEach(() => choices.clear())

async function start(overrides: Partial<RouteDeps> = {}): Promise<{ url: string; saved: { userId: string; pair: string; ops: readonly ProgressOp[] }[] }> {
  const saved: { userId: string; pair: string; ops: readonly ProgressOp[] }[] = []
  const deps: RouteDeps = {
    content: { read: (path) => (FILES[path] === undefined ? null : Buffer.from(FILES[path], 'utf8')) },
    store: {
      get: async (userId) => (userId === 'u1' ? finishLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, 'UTC') : null),
      apply: async (userId, pair, ops) => {
        saved.push({ userId, pair, ops })
        return ACK
      },
      getChoice: async (userId) => choices.get(userId) ?? null,
      setChoice: async (userId, pair) => {
        choices.set(userId, pair)
      },
    },
    extra: { run: async () => ({ ok: false, reason: 'no-model' }) },
    dictionary: { search: () => ({ hits: [], nextOffset: null, full: false, pack: 'absent', inflected: false }), word: () => ({ found: false, full: false, pack: 'absent' }), falseFriends: () => [], sources: () => ({ sources: [], packs: [] }), pack: { status: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }), ask: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }) } },
    ...overrides,
  }
  const handler = languageRoutes(deps)
  server = createServer((req, res) => void handler(req, res))
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return { url: `http://127.0.0.1:${address.port}`, saved }
}

const ProgressAnswer = z.object({ progress: ProgressSchema.nullable(), notModified: z.boolean() })

const asUser = (id: string): Record<string, string> => ({ 'x-dominevo-user-id': id })

const FILES: Readonly<Record<string, string>> = {
  'catalog.json': '{"levels":[]}',
  'en-it/a1/index.json': '{"level":"A1"}',
  'en-it/a1/meeting-people.json': '{"title":"Meeting people è"}',
  'en-it/a1/idioms.json': '{"idioms":[]}',
  'en-it/placement.json': '{"items":[]}',
  'en-it/grammar.json': '{"points":[]}',
  'en-it/stories/index.json': '{"stories":[]}',
  'en-it/stories/the-key.json': '{"title":"The key"}',
}

describe('content routes', () => {
  it('serves each built file with the exact byte length the catalog promised', async () => {
    const { url } = await start()
    for (const [route, path] of [
      ['catalog', 'catalog.json'],
      ['level/en-it/a1', 'en-it/a1/index.json'],
      ['unit/en-it/a1/meeting-people', 'en-it/a1/meeting-people.json'],
      ['idioms/en-it/a1', 'en-it/a1/idioms.json'],
      ['placement/en-it', 'en-it/placement.json'],
      ['grammar/en-it', 'en-it/grammar.json'],
      ['stories/en-it', 'en-it/stories/index.json'],
      ['story/en-it/the-key', 'en-it/stories/the-key.json'],
    ] as const) {
      const res = await fetch(`${url}/${route}`)
      const expected = Buffer.from(FILES[path] ?? '', 'utf8')
      expect(res.status).toBe(200)
      expect(res.headers.get('content-length')).toBe(String(expected.length))
      expect(Buffer.from(await res.arrayBuffer()).equals(expected)).toBe(true)
    }
  })

  it('answers 404 for a file that does not exist', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/unit/en-it/a1/nope`)).status).toBe(404)
    expect((await fetch(`${url}/level/en-it/c2`)).status).toBe(404)
  })

  it('never lets a path leave the content folder', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/unit/en-it/a1/..%2F..%2Fpackage`)).status).toBe(404)
    expect((await fetch(`${url}/level/..%2F..%2Fpackage/a1`)).status).toBe(404)
    expect((await fetch(`${url}/level/en-it/a1/extra`)).status).toBe(404)
    expect((await fetch(`${url}/modules/en-it-a1`)).status).toBe(404)
  })
})

describe('progress routes', () => {
  it('refuses a caller the hub did not identify', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/progress?pair=en-it`)).status).toBe(401)
  })

  it('says which operations it takes with every answer, changed or not, so a phone knows when to send a note it kept', async () => {
    const { url } = await start({ store: { get: async () => ({ ...emptyProgress('en-it', NOW), rev: 7 }), apply: async () => ACK, getChoice: async () => null, setChoice: async () => undefined } })
    const Takes = z.object({ takes: z.array(z.string()), notModified: z.boolean() })
    const whole = Takes.parse(await (await fetch(`${url}/progress?pair=en-it&rev=6`, { headers: asUser('u1') })).json())
    expect(whole).toMatchObject({ notModified: false, takes: [...OP_KINDS] })
    expect(whole.takes).toContain('notes')
    const same = Takes.parse(await (await fetch(`${url}/progress?pair=en-it&rev=7`, { headers: asUser('u1') })).json())
    expect(same).toMatchObject({ notModified: true, takes: [...OP_KINDS] })
  })

  it('reads the caller own progress, and null when there is none', async () => {
    const { url } = await start()
    const mine = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u1') })).json())
    expect(mine.progress?.completed['l1']?.best).toBe(1)
    const none = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u2') })).json())
    expect(none.progress).toBeNull()
  })

  it('answers notModified when the phone already holds the hub revision, and the document when it does not', async () => {
    const { url } = await start()
    const sameRev = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it&rev=0`, { headers: asUser('u1') })).json())
    expect(sameRev.notModified).toBe(false)
    expect(sameRev.progress).not.toBeNull()
    const known = (sameRev.progress?.rev ?? 0) + 4
    const newer = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it&rev=${known}`, { headers: asUser('u1') })).json())
    expect(newer.notModified).toBe(false)
  })

  it('applies a batch of operations under the caller id, never a user id from the body', async () => {
    const { url, saved } = await start()
    const body = JSON.stringify({ userId: 'someone-else', ops: [{ op: 'days', id: 'a', days: ['2026-03-10'] }] })
    const res = await fetch(`${url}/progress?pair=en-it`, { method: 'POST', headers: { ...asUser('u1'), 'content-type': 'application/json' }, body })
    expect(res.status).toBe(200)
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ userId: 'u1', pair: 'en-it' })
  })

  it('answers 400 to a body that is not a batch of operations, to an empty activity set, and to a bad pair', async () => {
    const { url, saved } = await start()
    const post = (path: string, body: string): Promise<Response> => fetch(`${url}${path}`, { method: 'POST', headers: asUser('u1'), body })
    expect((await post('/progress?pair=en-it', '{"level":"Z9"}')).status).toBe(400)
    expect((await post('/progress?pair=en-it', JSON.stringify({ ops: [{ op: 'settings', id: 'a', basedOn: 0, activities: [] }] }))).status).toBe(400)
    expect((await post('/progress?pair=en-it', JSON.stringify({ ops: [{ op: 'settings', id: 'a', basedOn: 0, activities: ['cards', 'telepathy'] }] }))).status).toBe(200)
    expect((await post('/progress?pair=zz-yy', JSON.stringify({ ops: [] }))).status).toBe(400)
    expect((await post('/progress', JSON.stringify({ ops: [] }))).status).toBe(400)
    expect(saved).toHaveLength(1)
  })

  it('keeps the body cap: a body over 512 KB is refused with 413', async () => {
    const { url, saved } = await start()
    const res = await fetch(`${url}/progress?pair=en-it`, { method: 'POST', headers: asUser('u1'), body: JSON.stringify({ ops: [], pad: 'x'.repeat(520 * 1024) }) })
    expect(res.status).toBe(413)
    expect(saved).toHaveLength(0)
  })

  it('the old whole-document PUT is gone', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/progress?pair=en-it`, { method: 'PUT', headers: asUser('u1'), body: '{}' })).status).toBe(404)
  })
})

describe('extra lesson route', () => {
  it('relays the model result, including the reason it is not available', async () => {
    const { url } = await start()
    const res = await fetch(`${url}/extra-lesson`, {
      method: 'POST',
      headers: asUser('u1'),
      body: JSON.stringify({ from: 'en', to: 'it', level: 'A1', topic: 'personal' }),
    })
    expect(await res.json()).toEqual({ ok: false, reason: 'no-model' })
  })

  it('refuses an unknown level', async () => {
    const { url } = await start()
    const res = await fetch(`${url}/extra-lesson`, { method: 'POST', headers: asUser('u1'), body: JSON.stringify({ from: 'en', to: 'it', level: 'Z9', topic: 'personal' }) })
    expect(res.status).toBe(400)
  })
})

describe('unknown routes', () => {
  it('answers 404', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/nope`)).status).toBe(404)
  })
})

describe('a newer document', () => {
  it('is answered 409 newer-version on read and on write, a typed reason and not a failure', async () => {
    const refuse = async (): Promise<never> => {
      throw new NewerDocument()
    }
    const { url } = await start({ store: { get: refuse, apply: refuse, getChoice: refuse, setChoice: refuse } })
    const read = await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u1') })
    expect(read.status).toBe(409)
    expect(await read.json()).toEqual({ error: 'newer-version' })
    const write = await fetch(`${url}/progress?pair=en-it`, { method: 'POST', headers: asUser('u1'), body: JSON.stringify({ ops: [] }) })
    expect(write.status).toBe(409)
  })
})

describe('errors and limits', () => {
  const post = (url: string, body: string, user = 'u1'): Promise<Response> =>
    fetch(url, { method: 'POST', headers: { ...asUser(user), 'content-type': 'application/json' }, body })
  const extraBody = JSON.stringify({ from: 'en', to: 'it', level: 'A1', topic: 'work' })

  it('answers 400 to a body that is not JSON, and 500 with a generic body (the detail logged) when the store breaks', async () => {
    const logged: string[] = []
    const { url } = await start({
      store: {
        get: async () => {
          throw new Error('disk exploded at /secret/path')
        },
        apply: async () => ACK,
        getChoice: async () => null,
        setChoice: async () => undefined,
      },
      log: (message) => logged.push(message),
    })
    expect((await post(`${url}/extra-lesson`, '{not json')).status).toBe(400)
    const res = await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u1') })
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('secret')
    expect(logged.join(' ')).toContain('disk exploded')
  })

  it('refuses a pair that is not <lang>-<lang>, on read and on write', async () => {
    const { url, saved } = await start()
    expect((await fetch(`${url}/progress?pair=zz-yy`, { headers: asUser('u1') })).status).toBe(400)
    expect((await fetch(`${url}/progress?pair=..%2F..%2Fx`, { method: 'POST', headers: asUser('u1'), body: '{"ops":[]}' })).status).toBe(400)
    expect(saved).toEqual([])
  })

  it('limits extra lessons per user per hour, and the window moves on', async () => {
    let clock = Date.parse('2026-03-10T08:00:00.000Z')
    const { url } = await start({ now: () => clock })
    for (let i = 0; i < 5; i++) expect((await post(`${url}/extra-lesson`, extraBody)).status).toBe(200)
    expect((await post(`${url}/extra-lesson`, extraBody)).status).toBe(429)
    expect((await post(`${url}/extra-lesson`, extraBody, 'u2')).status).toBe(200)
    clock += 61 * 60_000
    expect((await post(`${url}/extra-lesson`, extraBody)).status).toBe(200)
  })
})

describe('the chosen language pair', () => {
  it('is kept per learner and read back, and a learner who never chose gets null', async () => {
    const { url } = await start()
    const read = async (user: string): Promise<unknown> => (await fetch(`${url}/choice`, { headers: asUser(user) })).json()
    expect(await read('u1')).toEqual({ pair: null })
    const set = await fetch(`${url}/choice`, { method: 'POST', headers: asUser('u1'), body: JSON.stringify({ pair: 'it-de' }) })
    expect(set.status).toBe(200)
    expect(await read('u1')).toEqual({ pair: 'it-de' })
    expect(await read('u2')).toEqual({ pair: null })
  })

  it('refuses a pair that is not one, and a caller the hub did not name', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/choice`, { method: 'POST', headers: asUser('u1'), body: JSON.stringify({ pair: '../x' }) })).status).toBe(400)
    expect((await fetch(`${url}/choice`)).status).toBe(401)
  })
})

describe('an id map', () => {
  it('is answered with an empty 204 for a pair with no renames, so the phone has no 404 to log, and still 404 for a path that is not one', async () => {
    const { url } = await start()
    const none = await fetch(`${url}/idmap/it-de`)
    expect(none.status).toBe(204)
    expect(await none.text()).toBe('')
    expect((await fetch(`${url}/idmap/..%2Fx`)).status).toBe(404)
  })
})
