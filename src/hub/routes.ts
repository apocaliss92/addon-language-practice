/**
 * The addon's HTTP routes, served below `/addon/language-practice/backend/` behind the hub's own
 * login. The module bytes travel here as plain HTTP bodies (never a field of a cap call); the
 * hub puts the authenticated user's id in a header the client cannot forge, and every per-user
 * route trusts only that.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { CALLER_IS_ADMIN_HEADER, CALLER_USER_ID_HEADER, type DataPlaneHandler } from '@dominevo/types'
import { z } from 'zod'
import { LanguageSchema, LevelSchema, TopicSchema } from '../shared/content-schema.js'
import { PairSchema, type Progress } from '../shared/progress.js'
import { OP_KINDS, OpBatchSchema, type Ack, type OpBatch } from '../shared/progress-ops.js'
import { NewerDocument, TooManyIds } from './progress-store.js'
import type { ExtraLessonRequest } from './extra-lesson.js'
import { AI_FEATURES_ENABLED } from '../shared/ai-features.js'
import type { Exercise } from '../shared/content-schema.js'
import { PairIdSchema } from '../shared/content/common.js'
import { PackAskSchema, type PackAction, type PackProgress, type PackStatus } from '../shared/dictionary/download.js'
import { SearchQuerySchema, WordQuerySchema, type FalseFriendEntry, type SearchQuery, type SearchReply, type SourcesReply, type WordQuery, type WordReply } from '../shared/dictionary/schema.js'

/** Where the built content lives; a path is `catalog.json`, `<pair>/<level>/index.json`, `<pair>/<level>/<unit>.json`, `<pair>/<level>/idioms.json` or `<pair>/placement.json`. */
export interface ContentSource {
  read(path: string): Buffer | null
}

export type ExtraLessonResult =
  | { readonly ok: true; readonly exercises: readonly Exercise[] }
  | { readonly ok: false; readonly reason: 'no-model' | 'failed' | 'unreadable' | 'empty' }

/** The dictionary behind `dictionary/*`: our own words merged with the installed pack (`src/hub/dictionary/service.ts`). */
export interface DictionaryRoutes {
  search(query: SearchQuery): SearchReply
  word(query: WordQuery): WordReply
  /** The false friends of a pair; empty for a pair with no list. */
  falseFriends(pair: string): readonly FalseFriendEntry[]
  sources(): SourcesReply
  /** The download of the packs of a pair (`src/hub/dictionary/download.ts`): its state, and what a person asks of it. */
  readonly pack: {
    status(pair: string): PackProgress
    ask(pair: string, action: PackAction): PackProgress
  }
}

export interface RouteDeps {
  readonly content: ContentSource
  readonly dictionary: DictionaryRoutes
  readonly store: {
    get(userId: string, pair: string): Promise<Progress | null>
    apply(userId: string, pair: string, ops: OpBatch['ops']): Promise<Ack>
    /** The pair the learner last chose, or null. */
    getChoice(userId: string): Promise<string | null>
    setChoice(userId: string, pair: string): Promise<void>
  }
  readonly extra: { run(request: ExtraLessonRequest): Promise<ExtraLessonResult> }
  /** Where the detail of an unexpected failure goes; the caller only ever sees a generic body. */
  readonly log?: (message: string) => void
  readonly now?: () => number
}

/** Extra lessons call a model, so each learner gets a few per rolling hour. */
export const EXTRA_LESSONS_PER_HOUR = 5
const HOUR_MS = 60 * 60 * 1000

/** The caller sent something unreadable: the one failure that is theirs to fix. */
class BadRequest extends Error {}
class BodyTooLarge extends Error {}

const MAX_BODY_BYTES = 512 * 1024
const ID = /^[a-z0-9][a-z0-9-]*$/

const ChoiceSchema = z.object({ pair: PairSchema })
const ExtraRequestSchema = z.object({ from: LanguageSchema, to: LanguageSchema, level: LevelSchema, topic: TopicSchema })

function send(res: ServerResponse, status: number, body: string | Buffer, cache = 'no-store'): void {
  const bytes = typeof body === 'string' ? Buffer.from(body, 'utf8') : body
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': bytes.length, 'cache-control': cache })
  res.end(bytes)
}

const sendJson = (res: ServerResponse, status: number, value: unknown): void => send(res, status, JSON.stringify(value))

function callerId(req: IncomingMessage): string | null {
  const raw = req.headers[CALLER_USER_ID_HEADER]
  const value = Array.isArray(raw) ? raw[0] : raw
  return value === undefined || value === '' ? null : value
}

/** Whether the hub says the caller is an administrator: its header, set by the hub from the session and never by the caller. */
function callerIsAdmin(req: IncomingMessage): boolean {
  const raw = req.headers[CALLER_IS_ADMIN_HEADER]
  return (Array.isArray(raw) ? raw[0] : raw) === '1'
}

/** The progress of a pair as this caller is told it. */
const packStatusFor = (req: IncomingMessage, progress: PackProgress): PackStatus => ({ ...progress, canRemove: callerIsAdmin(req) })

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new BodyTooLarge('body too large')
    chunks.push(buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new BadRequest('invalid json')
  }
}

const CONTENT_HEADS: ReadonlySet<string> = new Set(['catalog', 'level', 'unit', 'idioms', 'placement', 'idmap', 'grammar', 'stories', 'story'])
const LEVEL_DIR = /^[a-c][12]$/

/**
 * The built file a request names, or null: `catalog`, `level/<pair>/<level>` (the index),
 * `unit/<pair>/<level>/<unit>`, `idioms/<pair>/<level>`, `placement/<pair>`, `grammar/<pair>` (the grammar spine, when the pair has one) and `idmap/<pair>` (the map of old ids to new, when the pair has one),
 * `stories/<pair>` (the list of the pair's stories) and `story/<pair>/<story>`. Every segment is an id, so
 * nothing can name a path outside the content folder.
 */
function contentPath(segments: readonly string[]): string | null {
  const [head, ...rest] = segments
  if (head === 'catalog') return rest.length === 0 ? 'catalog.json' : null
  if (rest.some((segment) => !ID.test(segment))) return null
  const [pair, level, unit] = rest
  switch (head) {
    case 'placement':
      return pair !== undefined && level === undefined ? `${pair}/placement.json` : null
    case 'grammar':
      return pair !== undefined && level === undefined ? `${pair}/grammar.json` : null
    case 'stories':
      return pair !== undefined && level === undefined ? `${pair}/stories/index.json` : null
    case 'story':
      return pair !== undefined && level !== undefined && unit === undefined ? `${pair}/stories/${level}.json` : null
    case 'idmap':
      return pair !== undefined && level === undefined ? `${pair}/id-map.json` : null
    case 'level':
    case 'idioms':
      return pair !== undefined && level !== undefined && LEVEL_DIR.test(level) && unit === undefined ? `${pair}/${level}/${head === 'level' ? 'index' : 'idioms'}.json` : null
    case 'unit':
      return pair !== undefined && level !== undefined && LEVEL_DIR.test(level) && unit !== undefined && rest.length === 3 ? `${pair}/${level}/${unit}.json` : null
    default:
      return null
  }
}

export function languageRoutes(deps: RouteDeps): DataPlaneHandler {
  const now = deps.now ?? Date.now
  const extraCalls = new Map<string, number[]>()
  /** Records one extra lesson for the learner, or says the hour's allowance is spent. */
  const takeExtraSlot = (userId: string): boolean => {
    const t = now()
    const recent = (extraCalls.get(userId) ?? []).filter((at) => t - at < HOUR_MS)
    if (recent.length >= EXTRA_LESSONS_PER_HOUR) {
      extraCalls.set(userId, recent)
      return false
    }
    extraCalls.set(userId, [...recent, t])
    return true
  }
  return async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://hub')
    const segments = url.pathname.split('/').filter((s) => s !== '')
    const head = segments[0]
    try {
      if (req.method === 'GET' && (head !== undefined && CONTENT_HEADS.has(head))) {
        const path = contentPath(segments)
        const bytes = path === null ? null : deps.content.read(path)
        // A pair with no renames has no id map: that is an answer ("nothing to move"), not a missing page, so it is not a 404 in the phone's log.
        if (bytes === null && head === 'idmap' && path !== null) return send(res, 204, '')
        if (bytes === null) return sendJson(res, 404, { error: 'not-found' })
        return send(res, 200, bytes)
      }
      // The dictionary reads like the content: nothing of the caller is in it, so it needs no caller id.
      if (head === 'dictionary' && req.method === 'GET' && segments.length === 2) {
        const query = Object.fromEntries(url.searchParams)
        switch (segments[1]) {
          case 'search': {
            const parsed = SearchQuerySchema.safeParse(query)
            return parsed.success ? sendJson(res, 200, deps.dictionary.search(parsed.data)) : sendJson(res, 400, { error: 'invalid query' })
          }
          case 'word': {
            const parsed = WordQuerySchema.safeParse(query)
            return parsed.success ? sendJson(res, 200, deps.dictionary.word(parsed.data)) : sendJson(res, 400, { error: 'invalid query' })
          }
          case 'false-friends': {
            const parsed = PairIdSchema.safeParse(query['pair'])
            return parsed.success ? sendJson(res, 200, { entries: deps.dictionary.falseFriends(parsed.data) }) : sendJson(res, 400, { error: 'pair required' })
          }
          case 'sources':
            return sendJson(res, 200, deps.dictionary.sources())
          case 'pack': {
            const parsed = PairIdSchema.safeParse(query['pair'])
            return parsed.success ? sendJson(res, 200, packStatusFor(req, deps.dictionary.pack.status(parsed.data))) : sendJson(res, 400, { error: 'pair required' })
          }
          default:
            return sendJson(res, 404, { error: 'not-found' })
        }
      }
      // A download is started, confirmed or cancelled by a person: never by a request nobody signed.
      if (head === 'dictionary' && req.method === 'POST' && segments.length === 2 && segments[1] === 'pack') {
        if (callerId(req) === null) return sendJson(res, 401, { error: 'unauthenticated' })
        const parsed = PackAskSchema.safeParse(await readJson(req))
        if (!parsed.success) return sendJson(res, 400, { error: 'invalid request' })
        // Deleting the dictionary of everyone is an administrator's: any signed-in learner may still start a download.
        if (parsed.data.action === 'remove' && !callerIsAdmin(req)) return sendJson(res, 403, { error: 'administrator-only' })
        return sendJson(res, 200, packStatusFor(req, deps.dictionary.pack.ask(parsed.data.pair, parsed.data.action)))
      }
      // Switched off, the route is not one: no caller check, no body read, the same 404 as any other path.
      const extraLesson = AI_FEATURES_ENABLED && head === 'extra-lesson'
      if (head === 'progress' || extraLesson || head === 'choice') {
        const userId = callerId(req)
        if (userId === null) return sendJson(res, 401, { error: 'unauthenticated' })
        if (head === 'choice' && req.method === 'GET') return sendJson(res, 200, { pair: await deps.store.getChoice(userId) })
        if (head === 'choice' && req.method === 'POST') {
          const parsed = ChoiceSchema.safeParse(await readJson(req))
          if (!parsed.success) return sendJson(res, 400, { error: 'pair required' })
          await deps.store.setChoice(userId, parsed.data.pair)
          return sendJson(res, 200, { pair: parsed.data.pair })
        }
        if (head === 'progress' && req.method === 'GET') {
          const pair = url.searchParams.get('pair')
          if (pair === null || !PairSchema.safeParse(pair).success) return sendJson(res, 400, { error: 'pair required' })
          const known = Number(url.searchParams.get('rev') ?? '0')
          const progress = await deps.store.get(userId, pair)
          // Revision 0 is "never synced": a migrated or fresh document is always sent whole.
          if (progress !== null && Number.isInteger(known) && known > 0 && progress.rev === known) return sendJson(res, 200, { progress: null, notModified: true, takes: OP_KINDS })
          return sendJson(res, 200, { progress, notModified: false, takes: OP_KINDS })
        }
        if (head === 'progress' && req.method === 'POST') {
          const pair = url.searchParams.get('pair')
          if (pair === null || !PairSchema.safeParse(pair).success) return sendJson(res, 400, { error: 'pair required' })
          const parsed = OpBatchSchema.safeParse(await readJson(req))
          if (!parsed.success) return sendJson(res, 400, { error: 'invalid operations' })
          return sendJson(res, 200, { ack: await deps.store.apply(userId, pair, parsed.data.ops) })
        }
        if (extraLesson && req.method === 'POST') {
          const parsed = ExtraRequestSchema.safeParse(await readJson(req))
          if (!parsed.success) return sendJson(res, 400, { error: 'invalid request' })
          if (!takeExtraSlot(userId)) return sendJson(res, 429, { error: 'rate-limited' })
          return sendJson(res, 200, await deps.extra.run(parsed.data))
        }
      }
      return sendJson(res, 404, { error: 'not-found' })
    } catch (error) {
      if (error instanceof BodyTooLarge) return sendJson(res, 413, { error: 'body too large' })
      if (error instanceof NewerDocument) return sendJson(res, 409, { error: 'newer-version' })
      if (error instanceof TooManyIds) return sendJson(res, 400, { error: error.message })
      if (error instanceof BadRequest) return sendJson(res, 400, { error: error.message })
      deps.log?.(`route failed: ${error instanceof Error ? error.message : String(error)}`)
      return sendJson(res, 500, { error: 'internal' })
    }
  }
}
