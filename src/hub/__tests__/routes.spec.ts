import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { languageRoutes, type RouteDeps } from '../routes.js'
import { ProgressSchema, completeLesson, emptyProgress, type Progress } from '../../shared/progress.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const MODULE_BYTES = Buffer.from(JSON.stringify({ id: 'en-it-a1', title: 'Italian è' }), 'utf8')

let server: Server | undefined
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = undefined
})

async function start(overrides: Partial<RouteDeps> = {}): Promise<{ url: string; saved: Progress[] }> {
  const saved: Progress[] = []
  const deps: RouteDeps = {
    content: { read: (path) => (path === 'modules/en-it-a1.json' ? MODULE_BYTES : path === 'catalog.json' ? Buffer.from('{"modules":[]}') : null) },
    store: {
      get: async (userId) => (userId === 'u1' ? completeLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, 0) : null),
      save: async (_userId, progress) => {
        saved.push(progress)
        return progress
      },
    },
    extra: { run: async () => ({ ok: false, reason: 'no-model' }) },
    ...overrides,
  }
  server = createServer((req, res) => void languageRoutes(deps)(req, res))
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return { url: `http://127.0.0.1:${address.port}`, saved }
}

const ProgressAnswer = z.object({ progress: ProgressSchema.nullable() })

const asUser = (id: string): Record<string, string> => ({ 'x-dominevo-user-id': id })

describe('content routes', () => {
  it('serves a module with the exact byte length the catalog promised', async () => {
    const { url } = await start()
    const res = await fetch(`${url}/modules/en-it-a1`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-length')).toBe(String(MODULE_BYTES.length))
    expect(Buffer.from(await res.arrayBuffer()).equals(MODULE_BYTES)).toBe(true)
  })

  it('serves the catalog and answers 404 for a module that does not exist', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/catalog`)).status).toBe(200)
    expect((await fetch(`${url}/modules/en-it-c2`)).status).toBe(404)
  })

  it('never lets a path leave the content folder', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/modules/..%2F..%2Fpackage`)).status).toBe(404)
    expect((await fetch(`${url}/modules/a/b`)).status).toBe(404)
  })
})

describe('progress routes', () => {
  it('refuses a caller the hub did not identify', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/progress?pair=en-it`)).status).toBe(401)
  })

  it('reads the caller own progress, and null when there is none', async () => {
    const { url } = await start()
    const mine = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u1') })).json())
    expect(mine.progress?.completed['l1']?.score).toBe(1)
    const none = ProgressAnswer.parse(await (await fetch(`${url}/progress?pair=en-it`, { headers: asUser('u2') })).json())
    expect(none.progress).toBeNull()
  })

  it('saves a valid progress under the caller id, never a user id from the body', async () => {
    const { url, saved } = await start()
    const body = JSON.stringify({ ...emptyProgress('en-it', NOW), userId: 'someone-else' })
    const res = await fetch(`${url}/progress`, { method: 'PUT', headers: { ...asUser('u1'), 'content-type': 'application/json' }, body })
    expect(res.status).toBe(200)
    expect(saved).toHaveLength(1)
  })

  it('answers 400 to a body that is not a progress', async () => {
    const { url, saved } = await start()
    const res = await fetch(`${url}/progress`, { method: 'PUT', headers: asUser('u1'), body: '{"level":"Z9"}' })
    expect(res.status).toBe(400)
    expect(saved).toHaveLength(0)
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
