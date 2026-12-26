/** The hub with the parts that use a language model switched off and on (`shared/ai-features.ts`). */
import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { languageRoutes, type RouteDeps } from '../routes.js'

const flag = vi.hoisted(() => ({ on: false }))
vi.mock('../../shared/ai-features.js', () => ({
  get AI_FEATURES_ENABLED() {
    return flag.on
  },
}))

let server: Server | null = null
afterEach(() => {
  server?.close()
  server = null
  flag.on = false
})

async function start(): Promise<{ readonly url: string; readonly run: ReturnType<typeof vi.fn<RouteDeps['extra']['run']>> }> {
  const run = vi.fn<RouteDeps['extra']['run']>(async () => ({ ok: false, reason: 'no-model' }))
  const unused = async (): Promise<never> => {
    throw new Error('not asked in this spec')
  }
  const handler = languageRoutes({
    content: { read: () => null },
    store: { get: unused, apply: unused, getChoice: unused, setChoice: unused },
    extra: { run },
    dictionary: { search: () => ({ hits: [], nextOffset: null, full: false, pack: 'absent', inflected: false }), word: () => ({ found: false, full: false, pack: 'absent' }), falseFriends: () => [], sources: () => ({ sources: [], packs: [] }), pack: { status: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }), ask: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }) } },
  })
  server = createServer((req, res) => void handler(req, res))
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return { url: `http://127.0.0.1:${address.port}`, run }
}

const answer = async (url: string, method: string, user: string | null, body?: string): Promise<{ readonly status: number; readonly body: string }> => {
  const res = await fetch(url, { method, ...(body === undefined ? {} : { body }), headers: user === null ? {} : { 'x-dominevo-user-id': user } })
  return { status: res.status, body: await res.text() }
}

const BODY = JSON.stringify({ from: 'en', to: 'it', level: 'A1', topic: 'work' })

describe('the extra lesson route, switched off', () => {
  it.each([
    ['a learner', 'POST', 'u1', BODY],
    ['nobody', 'POST', null, BODY],
    ['a body that is not JSON', 'POST', 'u1', '{not json'],
    ['a read', 'GET', 'u1', undefined],
  ] as const)('answers %s exactly as an unknown route, and asks no model', async (_who, method, user, body) => {
    const { url, run } = await start()
    const unknown = await answer(`${url}/no-such-route`, method, user, body)
    expect(unknown.status).toBe(404)
    expect(await answer(`${url}/extra-lesson`, method, user, body)).toEqual(unknown)
    expect(run).not.toHaveBeenCalled()
  })

  it('is there when switched on', async () => {
    flag.on = true
    const { url, run } = await start()
    expect((await answer(`${url}/extra-lesson`, 'POST', 'u1', BODY)).status).toBe(200)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
